"""Additional analyses and a derived, smoothed public replay without raw data or team weights."""

import sys, json
from engine import *
from xgboost import XGBRegressor


def export(ds):
    w = model(ds)
    meta = json.loads((DATA / f"{ds}.json").read_text())
    raw = Path(sys.argv[1]) / "data/cmapss_data"
    test = np.loadtxt(raw / f"test_{ds}.txt")
    x, g = normalize(w, test[:, 2:])
    ref = (w["mean"][:, w["idx"]] - w["lo"]) / w["span"]
    ends = []
    mutations = []
    pub = np.fromfile(DATA / f"{ds}.bin", "<f4").reshape(-1, 26).copy()
    for unit, a, n, p, y in meta["engines"]:
        b = a + n
        seq = windows(x[a:b])[-1]
        center = windows(ref[g[a:b]])[-1]
        batch = np.repeat(seq[None], len(w["idx"]), 0)
        for j, s in enumerate(w["idx"]):
            batch[j, :, j] = center[:, j]
        mutations.extend(batch)
        ends.append(seq)
        for k, c in enumerate(w["centers"]):
            ids = a + np.flatnonzero(g[a:b] == k)
            if len(ids):
                values = test[ids, 5:]
                smoothed = np.cumsum(values, axis=0)
                smoothed[3:] -= smoothed[:-3].copy()
                pub[ids, 3:24] = np.round(
                    smoothed / np.minimum(3, 1 + np.arange(len(ids)))[:, None], 4
                )
                pub[ids, :3] = c
    changes = np.concatenate(
        [
            predict(w, np.array(mutations[i : i + 400]))
            for i in range(0, len(mutations), 400)
        ]
    ).reshape(len(ends), -1)
    scores = predict(w, np.array(ends))
    assert max(abs(scores - np.array(meta["engines"])[:, 3])) < 0.001
    meta["impact"] = [
        [[int(w["idx"][i]), round(float(d[i]), 3)] for i in np.argsort(-abs(d))[:5]]
        for d in scores[:, None] - changes
    ]
    train = np.loadtxt(raw / f"train_{ds}.txt")

    # Independent compact browser model. Standardize against each operating regime.
    def summarize(a, training):
        a = a.astype("f").astype("d")
        _, grp = normalize(w, a[:, 2:])
        sig = w["sd"][grp]
        z = (a[:, 5:] - w["mean"][grp]) / np.where(sig < 0.0001, 1, sig)
        feats = []
        labels = []
        for uid in np.unique(a[:, 0]):
            v = z[a[:, 0] == uid]
            size = len(v)
            for end in range(30, size + 1, 4) if training else [size]:
                part = v[max(end - 30, 0) : end]
                feats.append(
                    np.r_[
                        part.mean(0), part.std(0), part[-5:].mean(0) - part[:5].mean(0)
                    ]
                )
                labels.append(min(125, size - end))
        return np.round(np.stack(feats), 6), labels

    X, Y = summarize(train, True)
    m = XGBRegressor(
        n_estimators=90,
        max_depth=4,
        learning_rate=0.08,
        n_jobs=2,
        random_state=42,
        base_score=80,
    )
    m.fit(X, Y)
    preds = m.predict(summarize(test, False)[0])
    meta["secondary"] = preds.tolist()
    meta["centers"] = w["centers"].tolist()

    def simple(t):
        if "leaf" in t:
            return t["leaf"]
        l, r = sorted(t["children"], key=lambda z: z["nodeid"])
        return [int(t["split"][1:]), t["split_condition"], simple(l), simple(r)]

    meta["trees"] = [
        simple(json.loads(t)) for t in m.get_booster().get_dump(dump_format="json")
    ]
    meta["public"] = False
    path = DATA / f"{ds}.json"
    path.write_text(json.dumps(meta, separators=(",", ":")))
    dst = Path(sys.argv[2])
    dst.mkdir(exist_ok=True, parents=True)
    pub.tofile(dst / f"{ds}.bin")
    meta["public"] = True
    (dst / path.name).write_text(json.dumps(meta, separators=(",", ":")))
    print(ds, "complete", flush=True)


for ds in SETS:
    export(ds)
