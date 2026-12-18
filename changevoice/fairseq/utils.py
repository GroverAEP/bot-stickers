import torch


def index_put(x, index, value):
    """Equivalente a fairseq.utils.index_put (in-place)."""
    x[index] = value
    return x


def softmax(x, dim, dtype=None):
    return torch.nn.functional.softmax(x, dim=dim, dtype=dtype)
