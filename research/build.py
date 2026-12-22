"""Build replay bundles from an extracted v3 folder. Never deserialize pickle files."""

import h5py, io, zipfile, sys, json
from engine import *

source = Path(sys.argv[1])
raw = source / "data/cmapss_data"
folder = source / "src/results"


def weights(tag):
    w = {}
    with (
        zipfile.ZipFile(folder / (tag + "_model.keras")) as z,
        h5py.File(io.BytesIO(z.read("model.weights.h5"))) as h,
    ):
        for i, key in enumerate(("gru/cell", "gru_1/cell", "dense", "dense_1")):
            for j, val in h["layers/" + key + "/vars"].items():
                w[f"{i}_{j}"] = val[:]
    return w


def run(ds):
    tag = ds + ("_v2" if ds[-1] in "24" else "")
    train = np.loadtxt(raw / f"train_{ds}.txt")[:, 2:]
    test = np.loadtxt(raw / f"test_{ds}.txt")
    saved = np.loadtxt(
        folder / f"{tag}_predictions.csv", delimiter=",", skiprows=1, usecols=(0, 1, 2)
    )
    truth = np.loadtxt(raw / f"RUL_{ds}.txt")
    assert np.array_equal(truth, saved[:, 2])
    w = weights(tag)
    w["idx"] = idx = np.where(train[:, 3:].std(0) > 1e-4)[0]
    groups = np.rint(train[:, 0])
    clusters = [train[groups == k] for k in np.unique(groups)]
    w["centers"] = np.array([a[:, :3].mean(0) for a in clusters])
    w["lo"] = np.array([a[:, 3:].min(0)[idx] for a in clusters])
    span = np.array([np.ptp(a[:, 3:], 0)[idx] for a in clusters])
    w["span"] = np.where(span < 1e-12, 1, span)
    w["mean"] = np.array([a[:, 3:].mean(0) for a in clusters])
    w["sd"] = np.array([a[:, 3:].std(0) for a in clusters])
    norm, g = normalize(w, test[:, 2:])
    end = np.r_[np.where(np.diff(test[:, 0]))[0], len(test) - 1]
    starts = np.r_[0, end[:-1] + 1]
    win = np.vstack([windows(norm[a : b + 1]) for a, b in zip(starts, end)])
    pred = predict(w, win[end])
    error = abs(pred - saved[:, 1])
    print(
        ds,
        len(test),
        len(idx),
        "max diff",
        error.max(),
        "mean",
        error.mean(),
        "pred",
        pred[:4],
        "reference",
        saved[:4, 1],
        flush=True,
    )
    if error.max() > 0.02:
        return
    np.savez(DATA / (ds + ".npz"), **w)
    if "--check" in sys.argv:
        return
    p = np.concatenate([predict(w, win[i : i + 512]) for i in range(0, len(win), 512)])
    print("rmse", np.mean((p[end] - truth) ** 2) ** 0.5, flush=True)
    np.column_stack((test[:, 2:], p, g)).astype("<f4").tofile(DATA / (ds + ".bin"))
    meta = {
        "engines": [
            [int(i + 1), int(a), int(b + 1 - a), float(p[b]), int(truth[i])]
            for i, (a, b) in enumerate(zip(starts, end))
        ],
        "mean": w["mean"].tolist(),
        "sd": w["sd"].tolist(),
        "maxDelta": float(error.max()),
    }
    (DATA / (ds + ".json")).write_text(json.dumps(meta))


for ds in SETS:
    run(ds)
