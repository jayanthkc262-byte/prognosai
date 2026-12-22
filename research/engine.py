"""Model-only NumPy implementation of the two reset-after Keras GRU layers."""

import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import numpy as np
from pathlib import Path
from functools import lru_cache

DATA = Path(__file__).resolve().parent / "dist" / "data"
SETS = ("FD001", "FD002", "FD003", "FD004")


def predict(w, x):
    for layer in (0, 1):
        u, v, b = [w[f"{layer}_{j}"] for j in range(3)]
        projected = (x @ u + b[0]).transpose(1, 0, 2)
        h = np.zeros((len(x), len(v)), np.float32)
        seq = []
        for gates in projected:
            rec = h @ v + b[1]
            z, r = np.split(
                1
                / (
                    1
                    + np.exp(
                        -np.clip(gates[:, : 2 * len(v)] + rec[:, : 2 * len(v)], -70, 70)
                    )
                ),
                2,
                1,
            )
            cand = np.tanh(gates[:, 2 * len(v) :] + r * rec[:, 2 * len(v) :])
            h = z * h + (1 - z) * cand
            seq.append(h)
        if layer == 0:
            x = np.stack(seq, axis=1)
    return (np.maximum(0, h @ w["2_0"] + w["2_1"]) @ w["3_0"] + w["3_1"]).ravel()


def windows(x):
    return np.lib.stride_tricks.sliding_window_view(
        np.pad(x, ((29, 0), (0, 0))), 30, 0
    ).transpose(0, 2, 1)


def normalize(w, x):
    groups = ((x[:, None, :3] - w["centers"]) ** 2).sum(-1).argmin(1)
    return ((x[:, 3:][:, w["idx"]] - w["lo"][groups]) / w["span"][groups]).astype(
        "f"
    ), groups


@lru_cache(4)
def model(ds):
    if ds not in SETS:
        raise ValueError("Unknown dataset")
    with np.load(DATA / (ds + ".npz"), allow_pickle=False) as f:
        return dict(f)
