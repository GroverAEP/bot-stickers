"""Stub mínimo de fairseq.

rvc-python usa fairseq solo para cargar el codificador HuBERT. En Python 3.12
fairseq 0.12.2 no se puede instalar, así que aquí lo sustituimos por
`transformers.HubertModel` (mismos pesos: facebook/hubert-base-ls960).
"""

__version__ = "0.12.2-stub"
