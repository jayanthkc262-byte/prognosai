"""Independent fixed protocol. Train only on FD001 training engines, score once at test endpoints."""

import sys, json
from pathlib import Path
import numpy as np
import torch
from torch import nn
from xgboost import XGBRegressor
from engine import DATA, windows

torch.set_num_threads(2)
torch.manual_seed(42)
root = Path(sys.argv[1]) / "data/cmapss_data"
train = np.loadtxt(root / "train_FD001.txt")
test = np.loadtxt(root / "test_FD001.txt")
actual = np.loadtxt(root / "RUL_FD001.txt")
assert len(actual) == 100
features = np.where(train[:, 5:].std(0) > 1e-4)[0] + 5
mu = train[:, features].mean(0)
sd = train[:, features].std(0)


def sequences(rows, training):
    x = []
    y = []
    for unit in np.unique(rows[:, 0]):
        part = rows[rows[:, 0] == unit]
        seq = windows((part[:, features] - mu) / sd)
        if training:
            x.extend(seq[29::3])
            y.extend(np.minimum(125, len(part) - part[29::3, 1]))
        else:
            x.append(seq[-1])
    return torch.tensor(np.stack(x), dtype=torch.float32), torch.tensor(
        y, dtype=torch.float32
    )


x, y = sequences(train, True)
t, _ = sequences(test, False)


def summary(a):
    return np.hstack((a.mean(1), a.std(1), a[:, -5:].mean(1) - a[:, :5].mean(1)))


results = {}


def score(name, p):
    e = p - actual
    results[name] = dict(
        rmse=float(np.sqrt(np.mean(e**2))),
        mae=float(np.mean(abs(e))),
        recall=float(100 * np.mean(p[actual <= 20] <= 20)),
    )
    print(name, results[name], flush=True)


model = XGBRegressor(
    n_estimators=120, max_depth=4, learning_rate=0.06, n_jobs=2, random_state=42
)
model.fit(summary(x), y.numpy())
score("XGBoost", model.predict(summary(t)))
for kind in (nn.GRU, nn.LSTM):
    rnn = kind(len(features), 32, batch_first=True)
    head = nn.Sequential(nn.Linear(32, 1), nn.Sigmoid())
    opt = torch.optim.Adam([*rnn.parameters(), *head.parameters()], lr=0.004)

    def forward(a):
        return head(rnn(a)[0][:, -1]).flatten()

    for epoch in range(12):
        for ids in torch.randperm(len(x)).split(128):
            loss = ((forward(x[ids]) - y[ids] / 125) ** 2).mean()
            opt.zero_grad()
            loss.backward()
            opt.step()
    with torch.no_grad():
        score(kind.__name__, forward(t).numpy() * 125)
(DATA / "benchmark.json").write_text(json.dumps(results))
