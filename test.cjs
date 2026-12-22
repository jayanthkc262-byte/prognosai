const { scoreCSV, schema, metrics, risk } = require("./dist/analytics.js");
const assert = require("node:assert/strict"),
  fs = require("node:fs");
assert.deepEqual([20, 20.01, 50, 50.01].map(risk), [2, 1, 1, 0]);
assert.throws(() => scoreCSV("wrong columns", {}));
let numEngines = 0,
  numCycles = 0;
for (const [s, target] of Object.entries({
  FD001: 14.88,
  FD002: 27.61,
  FD003: 13.96,
  FD004: 28.56,
})) {
  const m = require("./dist/data/" + s + ".json");
  assert(m.public);
  const data = new Float32Array(
    new Uint8Array(fs.readFileSync("dist/data/" + s + ".bin")).buffer,
  );
  assert(data.every(Number.isFinite));
  assert.equal(+metrics(m.engines).rmse.toFixed(2), target);
  numCycles += data.length / 26;
  numEngines += m.engines.length;
  for (const [id, start, n, p] of m.engines) {
    assert.equal(data[(start + n - 1) * 26 + 24], p);
    const sample = [schema.join(",")];
    for (let j = Math.max(0, n - 30); j < n; j++)
      sample.push(
        [
          id,
          j + 1,
          ...data.slice((start + j) * 26, (start + j) * 26 + 24),
        ].join(","),
      );
    assert(Number.isFinite(scoreCSV(sample.join("\n"), m)));
  }
}
assert.equal(numEngines, 707);
assert.equal(numCycles, 104897);
console.log(
  "PASS: 707 engines, 104897 cycles, four datasets and CSV inference",
);
