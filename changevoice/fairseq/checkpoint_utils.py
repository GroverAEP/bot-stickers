"""Carga de HuBERT compatible con la API de fairseq que espera rvc-python.

fairseq 0.12.2 no compila en Python 3.12. En vez de usarlo, cargamos su
checkpoint (`hubert_base.pt`, el que usa RVC) y copiamos los pesos en un
`transformers.HubertModel`, que tiene la misma arquitectura.

Importante: el checkpoint de RVC NO es `facebook/hubert-base-ls960`; es otro
modelo (ContentVec). Usar el de Hugging Face produce voz ininteligible.
"""

import pickle
import types

import torch
import torch.nn as nn
from transformers import HubertConfig, HubertModel

from fairseq.utils import index_put  # noqa: F401  (lo importa rvc-python)


class _Dummy:
    """Sustituto de las clases fairseq que aparecen al deserializar el .pt."""

    def __setstate__(self, state):
        if isinstance(state, dict):
            self.__dict__.update(state)

    def __init__(self, *args, **kwargs):
        pass


class _PermissiveUnpickler(pickle.Unpickler):
    def find_class(self, module, name):
        try:
            return super().find_class(module, name)
        except Exception:
            return type(name, (_Dummy,), {})


def _load_fairseq_state_dict(path):
    """Lee el state_dict de un checkpoint fairseq sin tener fairseq instalado."""
    fake = types.ModuleType("fake_pickle")
    fake.Unpickler = _PermissiveUnpickler
    for attr in ("load", "loads", "dump", "dumps", "Pickler", "HIGHEST_PROTOCOL"):
        setattr(fake, attr, getattr(pickle, attr))
    ckpt = torch.load(path, map_location="cpu", weights_only=False, pickle_module=fake)
    return ckpt["model"] if "model" in ckpt else ckpt


def _map_keys(sd):
    """Traduce nombres de fairseq a nombres de transformers."""
    out = {}
    for key, value in sd.items():
        new = key
        if key == "mask_emb":
            new = "masked_spec_embed"
        elif key.startswith("post_extract_proj."):
            new = "feature_projection.projection." + key.split(".", 1)[1]
        elif key.startswith("layer_norm."):
            new = "feature_projection.layer_norm." + key.split(".", 1)[1]
        elif key.startswith("feature_extractor.conv_layers."):
            partes = key.split(".")
            idx = partes[2]
            resto = ".".join(partes[3:])
            if resto.startswith("0."):
                new = f"feature_extractor.conv_layers.{idx}.conv." + resto.split(".", 1)[1]
            elif resto.startswith("2."):
                new = f"feature_extractor.conv_layers.{idx}.layer_norm." + resto.split(".", 1)[1]
        elif key == "encoder.pos_conv.0.weight_g":
            new = "encoder.pos_conv_embed.conv.parametrizations.weight.original0"
        elif key == "encoder.pos_conv.0.weight_v":
            new = "encoder.pos_conv_embed.conv.parametrizations.weight.original1"
        elif key.startswith("encoder.pos_conv.0."):
            new = "encoder.pos_conv_embed.conv." + key.split(".", 3)[3]
        elif key.startswith("encoder.layers."):
            new = key
            for viejo, nuevo in (
                ("self_attn_layer_norm.", "layer_norm."),
                ("self_attn.", "attention."),
                ("fc1.", "feed_forward.intermediate_dense."),
                ("fc2.", "feed_forward.output_dense."),
            ):
                if viejo in new:
                    new = new.replace(viejo, nuevo)
        if key == "label_embs_concat" or key == "final_proj.bias":
            continue
        out[new] = value.float()
    return out


class _HubertCompat(nn.Module):
    """Envuelve un HubertModel de transformers con la API de fairseq."""

    def __init__(self, checkpoint):
        super().__init__()
        cfg = HubertConfig.from_pretrained("facebook/hubert-base-ls960")
        self.w2v_model = HubertModel(cfg)
        # final_proj lo usa RVC v1; en v2 no se aplica.
        self.final_proj = nn.Linear(cfg.hidden_size, 256, bias=False)

        sd = _map_keys(_load_fairseq_state_dict(checkpoint))
        faltan, sobrantes = self.w2v_model.load_state_dict(sd, strict=False)
        if missing := [k for k in faltan if "final_proj" not in k]:
            print(f"[hubert] pesos faltantes: {len(missing)} (p. ej. {missing[:3]})")

    def extract_features(self, source, padding_mask=None, output_layer=12, **kwargs):
        attention_mask = None
        if padding_mask is not None:
            attention_mask = (~padding_mask).long()
        out = self.w2v_model(
            source, attention_mask=attention_mask, output_hidden_states=True
        )
        return (out.hidden_states[output_layer],)


def load_model_ensemble_and_task(paths, suffix="", **kwargs):
    """Devuelve el HuBERT de RVC con la API que espera rvc-python."""
    checkpoint = paths[0] if isinstance(paths, (list, tuple)) else paths
    return [_HubertCompat(checkpoint)], {}, None
