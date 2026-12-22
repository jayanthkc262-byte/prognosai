const sets = ["FD001", "FD002", "FD003", "FD004"],
  levels = ["Healthy", "Warning", "Critical"],
  palette = ["#3dddb0", "#ffb557", "#ff6877"];
const names = [
  "Fan inlet temperature",
  "LPC outlet temperature",
  "HPC outlet temperature",
  "LPT outlet temperature",
  "Fan inlet pressure",
  "Bypass duct pressure",
  "HPC outlet pressure",
  "Physical fan speed",
  "Physical core speed",
  "Engine pressure ratio",
  "HPC outlet static pressure",
  "Fuel flow / Ps30",
  "Corrected fan speed",
  "Corrected core speed",
  "Bypass ratio",
  "Burner fuel-air ratio",
  "Bleed enthalpy",
  "Demanded fan speed",
  "Demanded corrected fan speed",
  "HPT coolant bleed",
  "LPT coolant bleed",
];
const units = [
  "°R",
  "°R",
  "°R",
  "°R",
  "psia",
  "psia",
  "psia",
  "rpm",
  "rpm",
  "ratio",
  "psia",
  "",
  "rpm",
  "rpm",
  "ratio",
  "ratio",
  "",
  "rpm",
  "rpm",
  "lb/s",
  "lb/s",
];
const risk = (p) => (p <= 20 ? 2 : p <= 50 ? 1 : 0),
  mean = (a) => a.reduce((x, y) => x + y, 0) / a.length,
  sum = (a) => a.reduce((x, y) => x + y, 0),
  f = (x, n = 1) => Number(x).toFixed(n),
  code = (id) => "ENG-" + String(id).padStart(3, "0"),
  signed = (x) => (x > 0 ? "+" : "") + f(x, 2);
function metrics(rows) {
  const err = rows.map((r) => r[3] - r[4]),
    matrix = levels.map((_, i) =>
      levels.map(
        (_, j) =>
          rows.filter((r) => risk(r[4]) === i && risk(r[3]) === j).length,
      ),
    ),
    hits = matrix[2][2];
  return {
    rmse: Math.sqrt(mean(err.map((d) => d * d))),
    mae: mean(err.map(Math.abs)),
    recall: (100 * hits) / sum(matrix[2]),
    precision: (100 * hits) / sum(matrix.map((r) => r[2])),
    matrix,
    p90: err.map(Math.abs).sort((a, b) => a - b)[
      Math.ceil(0.9 * err.length) - 1
    ],
  };
}
function scoreCSV(text, m) {
  let lines = text.trim().split(/\r?\n/),
    header = lines
      .shift()
      .trim()
      .replace(/^\uFEFF/, "");
  if (header !== schema.join(","))
    throw Error("Use the exact header from the sample CSV.");
  if (!lines.length || lines.length > 5000)
    throw Error("Use 1 to 5,000 cycles for one engine.");
  let last = 0,
    uid,
    vec = lines
      .map((line, i) => {
        const parts = line.split(","),
          a = parts.map(Number);
        if (
          a.length !== 26 ||
          parts.some((p) => !p.trim()) ||
          a.some((k) => !Number.isFinite(k) || Math.abs(k) > 1e8) ||
          !Number.isInteger(a[0]) ||
          a[0] < 1 ||
          !Number.isInteger(a[1]) ||
          a[1] < 1
        )
          throw Error("Invalid numeric data at line " + (i + 2));
        if (i && (uid !== a[0] || a[1] !== last + 1))
          throw Error(
            "Use one engine with consecutive cycles in ascending order.",
          );
        last = a[1];
        uid = a[0];
        let d = m.centers.map((c) => sum(c.map((v, j) => (v - a[j + 2]) ** 2))),
          g = d.indexOf(Math.min(...d));
        return a
          .slice(5)
          .map(
            (v, j) =>
              (Math.fround(v) - m.mean[g][j]) /
              (m.sd[g][j] < 0.0001 ? 1 : m.sd[g][j]),
          );
      })
      .slice(-30);
  let cols = names.map((_, i) => vec.map((r) => r[i])),
    features = [
      ...cols.map(mean),
      ...cols.map((c) => {
        let avg = mean(c);
        return Math.sqrt(mean(c.map((v) => (v - avg) ** 2)));
      }),
      ...cols.map((c) => mean(c.slice(-5)) - mean(c.slice(0, 5))),
    ];
  function walk(t) {
    return typeof t === "number"
      ? t
      : walk(
          t[
            Math.fround(+features[t[0]].toFixed(6)) < Math.fround(t[1]) ? 2 : 3
          ],
        );
  }
  return 80 + sum(m.trees.map(walk));
}
const schema = [
  "unit_number",
  "time_in_cycles",
  ...Array.from({ length: 3 }, (_, i) => "op_setting_" + (i + 1)),
  ...names.map((_, i) => "sensor_" + (i + 1)),
];
if (typeof module !== "undefined")
  module.exports = { scoreCSV, schema, metrics, risk };
