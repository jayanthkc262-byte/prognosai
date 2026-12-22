"use strict";
const $ = (s) => document.querySelector(s),
  I = (n, size = 18) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(
      icons[n] || icons.info
    )
      .map(
        ([k, a]) =>
          "<" +
          k +
          " " +
          Object.entries(a)
            .map(([j, v]) => j + '="' + v + '"')
            .join(" ") +
          " />",
      )
      .join("")}</svg>`;
const btn = (a, t, icon = "", cls = "", label = t) =>
  `<button type="button" class="${cls}" data-act="${a}" title="${label}" aria-label="${label}">${icon ? I(icon) : ""}${t}</button>`;
const select = (id, items, v, label) =>
  `<select aria-label="${label}" id="${id}">${items.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? "selected" : ""}>${t}</option>`).join("")}</select>`;
const badge = (k) => `<span class="badge level${k}">${levels[k]}</span>`;
const get = (key, d) => {
  try {
    return JSON.parse(localStorage.getItem("p4." + key)) ?? d;
  } catch {
    return d;
  }
};
function save(key, v) {
  try {
    localStorage.setItem("p4." + key, JSON.stringify(v));
  } catch {
    toast("Storage unavailable. Changes will last for this tab only.");
  }
}
const menu = {
  Overview: "layout-dashboard",
  Fleet: "layers",
  Sensors: "activity",
  Alerts: "bell",
  Analytics: "chart-no-axes-combined",
};
let db = {},
  bench = {},
  ds = "FD001",
  id = 4,
  c = 1,
  raw,
  rec,
  m,
  cache = {},
  page = "Overview",
  tick = null,
  speed = 2,
  range = 60,
  sensor = 3,
  other = -1,
  filter = -1,
  sort = "Priority",
  alertFilter = "Open",
  seq = 0,
  active = false,
  timeout;
const escapeHTML = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const log = get("events", []),
  plans = get("tasks", []),
  prefs = get("preferences", { light: false, notify: false, sound: false });
const cycle = (i = c) => raw.subarray((rec[1] + i - 1) * 26, (rec[1] + i) * 26),
  series = (j, k = 1) =>
    Array.from({ length: c - k + 1 }, (_, i) => cycle(k + i)[j]),
  rul = () => cycle()[24],
  eng = () => ds + " / " + code(id),
  key = () => ds + "-" + id;
function toast(t) {
  const info = $("#message");
  if (info && $("dialog").open) {
    info.textContent = t;
    return;
  }
  clearTimeout(timeout);
  $("#toast").textContent = t;
  $("#toast").className = "show";
  timeout = setTimeout(() => ($("#toast").className = ""), 4200);
}
function modal(t, h) {
  stop();
  $("#detail").innerHTML = "<h2>" + t + "</h2>" + h;
  const d = $("dialog");
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
async function getData(path, bin = false) {
  const r = await fetch("data/" + path);
  if (!r.ok) throw Error("File unavailable");
  return bin ? new Float32Array(await r.arrayBuffer()) : r.json();
}
async function boot() {
  try {
    const all = await Promise.all(sets.map((d) => getData(d + ".json")));
    db = Object.fromEntries(sets.map((s, i) => [s, all[i]]));
    bench = await getData("benchmark.json");
    const q = new URLSearchParams(location.search);
    await load(
      sets.includes(q.get("set")) ? q.get("set") : ds,
      Number(q.get("engine")) || id,
    );
  } catch (e) {
    console.error(e);
    $("#view").innerHTML =
      "<article>Could not load the replay. Check that all data files are available. " +
      btn("retry", "Retry") +
      "</article>";
  }
}
async function load(s, n, target) {
  stop();
  const token = ++seq;
  active = false;
  $("#view").innerHTML = "<article>Opening " + s + "…</article>";
  try {
    cache[s] ??= await getData(s + ".bin", true);
    if (token !== seq) return;
    if (cache[s].length !== sum(db[s].engines.map((e) => e[2])) * 26)
      throw Error("Incomplete telemetry");
    ds = s;
    m = db[s];
    raw = cache[s];
    rec = m.engines[n - 1] || m.engines[0];
    id = rec[0];
    c = rec[2];
    active = true;
    history.replaceState(
      null,
      "",
      "?set=" + ds + "&engine=" + id + (target ? "#" + target : location.hash),
    );
    check();
    render();
  } catch (e) {
    console.error(e);
    $("#view").innerHTML =
      "<article>Replay interrupted. " +
      btn("retry", "Reload data") +
      "</article>";
  }
}
function header() {
  document.body.classList.toggle("light", !!prefs.light);
  $("nav").innerHTML = Object.entries(menu)
    .map(
      ([k, v]) =>
        `<a class="${page === k ? "selected" : ""}" href="#${k}">${I(v, 17)}${k}</a>`,
    )
    .join("");
  $("#tools").innerHTML =
    btn("ask", "Ask AI", "sparkles", "ai") +
    btn("theme", "", prefs.light ? "moon" : "sun", "square", "Switch theme") +
    btn("settings", "", "settings", "square", "Settings") +
    btn(
      "bell",
      "",
      "bell",
      "square " + (log.some((x) => !x.ack) ? "unread" : ""),
      "Notification center",
    );
  $("#top").innerHTML =
    `<div><h1>${{ Overview: "Engine overview", Fleet: "Fleet health", Sensors: "Sensor explorer", Alerts: "Alert center", Analytics: "Model analytics" }[page]}</h1><div class="meta">${I("radio", 16)} NASA C-MAPSS <i></i> ${m.public ? "Smoothed historical replay" : "Historical replay"}</div></div>
<div class="row controls">${select(
      "dataset",
      sets.map((d) => [d, d]),
      ds,
      "Dataset",
    )}${select(
      "engine",
      m.engines.map((r) => [r[0], code(r[0])]),
      id,
      "Engine",
    )}${btn("report", "Report", "download", "primary")}</div>`;
  $("footer").innerHTML =
    `<span>PrognosAI 4.0 &nbsp; / &nbsp; Jayanth K C & team · Educational simulation only</span>${btn("about", "Data & methodology", "book-open", "flat")}`;
}
function render() {
  if (!active) return;
  stop();
  page = Object.hasOwn(menu, location.hash.slice(1))
    ? location.hash.slice(1)
    : "Overview";
  header();
  $("#view").innerHTML = {
    Overview: overview,
    Fleet: fleet,
    Sensors: sensors,
    Alerts: alerts,
    Analytics: analytics,
  }[page]();
  if (page === "Fleet") table();
  if (page === "Overview" || page === "Sensors") refresh();
}
function transport() {
  return `<div class="transport row">${btn("play", "", "play", "round", "Play replay")}${btn("reset", "", "rotate-ccw", "square", "First cycle")}<span id="at"></span><input aria-label="Replay cycle" id="slider" min="1" max="${rec[2]}" type="range" value="${c}">${select(
    "speed",
    [1, 2, 5, 10, 20].map((v) => [v, v + "×"]),
    speed,
    "Cycles per second",
  )}</div>`;
}
function overview() {
  return `<div class="grid hero"><article class="visual"><div class="row between"><div class="row"><h2>${code(id)}</h2><span id="status"></span></div><div class="row"><span class="muted">Turbofan</span>${btn("expand", "", "maximize", "square", "Expand engine")}</div></div>
<div class="stage"><div class="machine"><img src="assets/engine.png" alt="Illustrative cutaway of a simulated turbofan engine">
${[
  [0, 17, 43, "Fan"],
  [2, 44, 28, "Compressor"],
  [3, 79, 39, "Turbine"],
  [8, 58, 71, "Core"],
]
  .map(
    ([s, x, y, t], i) =>
      `<button data-act="part:${s}" style="left:${x}%;top:${y}%" class="point p${i}" aria-label="${t}"><b></b><span>${t}</span></button>`,
  )
  .join("")}</div></div>${transport()}</article>
<article class="life"><div class="row between"><h2>Remaining useful life</h2>${btn("explain", "", "info", "square", "How this estimate works")}</div><div id="dial"></div><div id="insight"></div></article></div>
<div id="cards" class="grid four"></div><div class="grid lower"><article id="plot"></article><article>${distribution()}</article></div>`;
}
function gauge() {
  const v = rul(),
    k = risk(v),
    color = palette[k],
    theta = Math.min(1, Math.max(0, v / 125)),
    xy = (t, r) => [
      160 - r * Math.cos(t * Math.PI),
      149 - r * Math.sin(t * Math.PI),
    ],
    arc = (a, b, r) =>
      "M" + xy(a, r) + " A" + r + " " + r + " 0 0 1 " + xy(b, r);
  return `<svg viewBox="0 0 320 180" role="img" aria-label="${f(v)} cycles">
<path d="${arc(0, 1, 130)}" stroke="var(--line)" stroke-width="14" fill="none" stroke-linecap="round"/>
<path d="${arc(0, theta, 130)}" stroke="${color}" stroke-width="14" fill="none" stroke-linecap="round"/>
${Array.from({ length: 51 }, (_, i) => `<path d="M${xy(i / 50, 115)} L${xy(i / 50, i % 5 ? 110 : 104)}" stroke="var(--sub)" opacity="${i % 5 ? 0.45 : 1}"/>`).join("")}
<circle cx="${xy(theta, 130)[0]}" cy="${xy(theta, 130)[1]}" r="5" fill="#fff"/>
<g text-anchor="middle" fill="var(--sub)" font-size="14"><text x="160" y="125" font-weight="650" font-size="54" letter-spacing="-3" fill="var(--text)">${f(v)}</text><text x="160" y="149">cycles</text><text x="30" y="174">0</text><text x="290" y="174">125</text></g></svg>`;
}
const tiles = [
  [3, "Turbine outlet", "thermometer", "#52dcef"],
  [8, "Core speed", "gauge", "#ab94ff"],
  [6, "Compressor pressure", "activity", "#ffb565"],
  [7, "Fan speed", "fan", "#46ddb4"],
];
function spark(a, color) {
  let lo = Math.min(...a),
    hi = Math.max(...a);
  return `<svg viewBox="0 0 100 42" preserveAspectRatio="none"><polyline stroke="${color}" fill="none" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${a.map((x, i) => [(i * 100) / (a.length - 1 || 1), hi === lo ? 21 : 38 - (34 * (x - lo)) / (hi - lo)]).join(" ")}"/></svg>`;
}
function cards() {
  return tiles
    .map(
      ([j, t, icon, col]) =>
        `<button data-act="sensor:${j}" class="tile" style="--h:${col}"><span class="row">${I(icon)}${t}</span><strong>${f(cycle()[j + 3], j === 6 ? 2 : 1)} <small>${units[j]}</small></strong>${spark(series(j + 3, Math.max(1, c - 29)), col)}</button>`,
    )
    .join("");
}
function distribution() {
  let total = m.engines.length,
    counts = levels.map(
      (_, i) => m.engines.filter((e) => risk(e[3]) === i).length,
    );
  return `<div class="row between"><h2>Fleet health</h2>${btn("fleet", "View fleet", "", "flat")}</div><div class="distrib"><div class="donut" style="background:conic-gradient(${palette[0]} 0 ${(100 * counts[0]) / total}%,${palette[1]} 0 ${100 * (1 - counts[2] / total)}%,${palette[2]} 0)"><div><strong>${total}</strong>Engines</div></div><div>${counts.map((n, i) => `<button data-act="fleet:${i}" class="legend level${i}">${levels[i]} <b>${n}</b></button>`).join("")}</div></div><small>${ds} · Final recorded cycle per engine</small>`;
}
function z(j) {
  const g = cycle()[25],
    s = m.sd[g][j];
  return s < 0.0001 ? 0 : (cycle()[j + 3] - m.mean[g][j]) / s;
}
function shifts() {
  return names
    .map((_, j) => j)
    .filter((j) => Math.abs(z(j)) >= 4)
    .sort((a, b) => Math.abs(z(b)) - Math.abs(z(a)));
}
function refresh() {
  $("#slider").value = c;
  $("#slider").style.setProperty(
    "--progress",
    ((c - 1) / (rec[2] - 1)) * 100 + "%",
  );
  $("#at").innerHTML = "Cycle <b>" + c + "</b> / " + rec[2];
  if (page === "Overview") {
    $("#status").innerHTML = badge(risk(rul()));
    $("#dial").innerHTML = gauge();
    let delta = rul() - cycle(Math.max(1, c - 10))[24],
      out = shifts();
    $("#insight").innerHTML =
      `<div class="row between"><b>${I("sparkles", 16)} Model insight</b>${btn("explain", "Details", "", "flat")}</div><p>${c < 30 ? "Short history. The GRU uses left padding until cycle 30." : `Estimate ${delta < 0 ? "fell" : "rose"} ${f(Math.abs(delta))} cycles over the last 10. ${out.length ? out.length + " unusual channels." : risk(rul()) === 0 ? "Above the 50-cycle watch threshold." : risk(rul()) === 1 ? "Within the 20–50 cycle watch band." : "At or below the 20-cycle critical threshold."}`}</p>`;
    $("#cards").innerHTML = cards();
  } else {
    sensorGrid();
  }
  plot();
}

function plot() {
  const a = Math.max(1, c - range + 1),
    comparing = other >= 0;
  let channels = [sensor, ...(comparing ? [other] : [])],
    ys = channels.map((j) => series(j + 3, a));
  let vals = ys.map((v, i) =>
    comparing
      ? v.map((x, t) => {
          let g = cycle(a + t)[25],
            j = channels[i];
          return m.sd[g][j] < 0.0001 ? 0 : (x - m.mean[g][j]) / m.sd[g][j];
        })
      : v,
  );
  let lo = Math.min(...vals.flat()),
    hi = Math.max(...vals.flat()),
    pad = (hi - lo) * 0.1 || 0.5;
  lo -= pad;
  hi += pad;
  const X = (i) => 70 + (700 * (i - a)) / (c - a || 1),
    Y = (v) => 12 + ((hi - v) / (hi - lo)) * 164,
    path = (v) =>
      v.map((x, i) => (i ? "L" : "M") + X(a + i) + "," + Y(x)).join(" ");
  $("#plot").innerHTML =
    `<div class="row between"><h2>Sensor trends</h2>${select(
      "range",
      [
        [30, "30 cycles"],
        [60, "60 cycles"],
        [120, "120 cycles"],
        [999, "All cycles"],
      ],
      range,
      "Graph window",
    )}</div><div class="row compare">${[sensor, other].map((v, i) => select(i ? "other" : "sensor", [...(i ? [[-1, "Compare channel"]] : []), ...names.map((n, j) => [j, "S" + (j + 1) + " · " + n])], v, i ? "Compare sensor" : "Primary sensor")).join("")}</div>
<small>${comparing ? "Standard deviations from regime mean" : units[sensor] || "Recorded values"} · ${m.public ? "Up to 3 readings averaged per regime" : "Recorded telemetry"}</small>
<div class="chart"><svg viewBox="0 0 790 210" role="img" aria-label="Sensor values by cycle"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#38cfe8" stop-opacity=".22"/><stop offset="1" stop-color="#38cfe8" stop-opacity="0"/></linearGradient></defs>
${Array.from({ length: 5 }, (_, i) => `<path stroke="var(--line)" stroke-dasharray="4 5" d="M70 ${12 + i * 41}h700"/><text x="61" y="${17 + i * 41}" text-anchor="end">${f(hi - (i * (hi - lo)) / 4, hi - lo < 1 ? 3 : 1)}</text>`).join("")}
${Array.from(
  { length: Math.min(c - a + 1, 7) },
  (_, i) => a + Math.round((i * (c - a)) / Math.min(6, c - a || 1)),
)
  .map((t) => `<text x="${X(t)}" y="202" text-anchor="middle">${t}</text>`)
  .join("")}
<path d="${path(vals[0])} L${X(c)},176 L70,176Z" fill="url(#fill)"/>
${vals.map((v, i) => `<path d="${path(v)}" stroke="${i ? "#ab94ff" : "var(--cyan)"}" stroke-width="2.2" stroke-linejoin="round" fill="none"/><circle cx="${X(c)}" cy="${Y(v.at(-1))}" r="4" fill="${i ? "#ab94ff" : "var(--cyan)"}"/>`).join("")}</svg><output></output></div>`;
  const chart = $(".chart"),
    tip = $("output");
  chart.onpointermove = (ev) => {
    const r = chart.getBoundingClientRect(),
      t = Math.max(
        0,
        Math.min(
          c - a,
          Math.round(
            ((((ev.clientX - r.left) / r.width) * 790 - 70) / 700) * (c - a),
          ),
        ),
      );
    tip.textContent =
      "Cycle " +
      (a + t) +
      " · " +
      ys.map((v, i) => "S" + (channels[i] + 1) + " " + f(v[t], 4)).join(" / ");
    tip.style.left =
      Math.max(0, Math.min(r.width - 220, ev.clientX - r.left)) + "px";
    tip.style.display = "block";
  };
  chart.onpointerleave = () => (tip.style.display = "none");
}
function sensors() {
  return `<article>${transport()}<div id="plot"></div><div id="ops"></div></article><div class="row between heading"><h2>All 21 channels</h2>${btn("telemetry", "Export CSV", "download")}</div><div id="channels" class="grid"></div>`;
}
function sensorGrid() {
  $("#ops").innerHTML =
    "Operating settings &nbsp; " +
    Array.from(cycle().slice(0, 3))
      .map((v, i) => "OP" + (i + 1) + " &nbsp;<b>" + f(v, 4) + "</b>")
      .join(" &nbsp; · &nbsp; ") +
    " &nbsp; / &nbsp; Regime " +
    (cycle()[25] + 1);
  $("#channels").innerHTML = names
    .map(
      (n, i) =>
        `<button data-act="pick:${i}" class="channel ${sensor === i ? "sel" : ""}"><small>S${i + 1} · ${n}</small><strong>${f(cycle()[3 + i], 4)} <small>${units[i]}</small></strong>${spark(series(i + 3, Math.max(1, c - 49)), Math.abs(z(i)) >= 4 ? palette[1] : "var(--cyan)")}<small>${m.sd[cycle()[25]][i] < 0.0001 ? "Flat training baseline" : signed(z(i)) + " σ vs. regime"}</small></button>`,
    )
    .join("");
}
function grid(titles, rows) {
  return `<div class="scroll"><table><thead><tr>${titles.map((n) => "<th>" + n + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
}
function fleet() {
  return `<div class="grid four">${[-1, 0, 1, 2].map((k) => `<button data-act="filter:${k}" class="count level${k} ${filter === k ? "sel" : ""}">${levels[k] || "All engines"}<strong>${m.engines.filter((e) => k < 0 || risk(e[3]) === k).length}</strong></button>`).join("")}</div>
<article><div class="row between"><h2>Final-cycle estimates</h2><div class="row"><input id="search" type="search" aria-label="Find engine" placeholder="Find engine…">${select(
    "sort",
    ["Priority", "Engine ID", "Largest error"].map((t) => [t, t]),
    sort,
    "Sort engines",
  )}${btn("fleetCSV", "CSV", "download")}</div></div><p>Compare engines at their last recorded cycle. Open any row to replay its history.</p><div id="table"></div></article>`;
}
function filtered() {
  let q = $("#search").value.toLowerCase().trim();
  return m.engines
    .filter(
      (e) =>
        (filter < 0 || risk(e[3]) === filter) &&
        code(e[0]).toLowerCase().includes(q),
    )
    .sort((a, b) =>
      sort === "Engine ID"
        ? a[0] - b[0]
        : sort === "Priority"
          ? a[3] - b[3]
          : Math.abs(b[3] - b[4]) - Math.abs(a[3] - a[4]),
    );
}
function table() {
  let rows = filtered();
  $("#table").innerHTML = rows.length
    ? grid(
        [
          "Engine",
          "Status",
          "RUL estimate",
          "Actual RUL",
          "Error",
          "Last cycle",
          "Review",
        ],
        rows.map(([u, a, n, p, y]) => [
          btn("open:" + u, code(u), "", "flat"),
          badge(risk(p)),
          f(p, 2),
          y,
          signed(p - y),
          n,
          btn("plan:" + u, "Schedule", "calendar"),
        ]),
      )
    : "No engines match this filter.";
}
function analytics() {
  let v = metrics(m.engines),
    x = metrics(
      m.engines.map((e, i) => [...e.slice(0, 3), m.secondary[i], e[4]]),
    );
  return `<div class="grid four">${[
    ["RMSE", f(v.rmse, 2)],
    ["MAE", f(v.mae, 2)],
    ["Critical recall", f(v.recall) + "%"],
    ["Critical precision", f(v.precision) + "%"],
  ]
    .map(
      ([t, a]) => `<article class="count">${t}<strong>${a}</strong></article>`,
    )
    .join("")}</div>
<article><div class="row between"><h2>GRU evaluation · 707 test engines</h2>${btn("metrics", "Results", "download")}</div>${grid(
    [
      "Dataset",
      "Engines",
      "RMSE",
      "MAE",
      "Critical precision",
      "Critical recall",
    ],
    sets.map((d) => {
      let r = db[d].engines,
        s = metrics(r);
      return [
        d,
        r.length,
        f(s.rmse, 2),
        f(s.mae, 2),
        f(s.precision) + "%",
        f(s.recall) + "%",
      ];
    }),
  )}<p>One prediction per engine at the last recorded cycle. Error units are cycles. Critical means 20 cycles or fewer.</p></article>
<div class="grid halves"><article><h2>Confusion matrix · ${ds}</h2>${grid(
    ["Actual / predicted", ...levels],
    v.matrix.map((r, i) => [
      levels[i],
      ...r.map((n, j) => (i === j ? '<b class="level0">' + n + "</b>" : n)),
    ]),
  )}<p>Missed critical cases: ${sum(v.matrix[2].slice(0, 2))} of ${sum(v.matrix[2])}. The 90th percentile absolute error is ${f(v.p90)} cycles.</p></article>
<article><h2>Run a CSV prediction</h2><p>Use raw ${ds} readings for one engine. The browser runs an independent XGBoost model locally. Its endpoint RMSE is ${f(x.rmse, 2)} cycles.</p>
<div class="row">${btn("sample", "Sample CSV", "download")}<input aria-label="Engine CSV" type="file" id="csv" accept=".csv"></div><div id="result" role="status"></div><small>Maximum 5,000 consecutive rows, 2 MB. Only the last 30 rows enter the model. ${m.public ? "Sample uses smoothed readings for demonstration." : ""}</small></article></div>
<article><h2>Independent experiment · FD001</h2>${grid(
    ["Fresh model", "RMSE", "MAE", "Critical recall"],
    Object.entries(bench).map(([k, b]) => [
      k,
      f(b.rmse, 2),
      f(b.mae, 2),
      f(b.recall) + "%",
    ]),
  )}<p>Trained on the FD001 training engines and scored at 100 separate test endpoints. These small comparison models use a different training recipe from the replay GRU and CSV tool.</p>${btn("about", "Methodology", "book-open")}</article>`;
}
function stop() {
  clearInterval(tick);
  tick = null;
  document.body.classList.remove("playing");
  const p = $("[data-act=play]");
  if (p) {
    p.innerHTML = I("play");
    p.title = "Play replay";
    p.setAttribute("aria-label", p.title);
  }
}
function play() {
  if (tick) {
    stop();
    return;
  }
  if (c >= rec[2]) {
    c = 1;
    refresh();
    check();
  }
  const p = $("[data-act=play]");
  p.innerHTML = I("pause");
  p.title = "Pause replay";
  p.setAttribute("aria-label", p.title);
  document.body.classList.add("playing");
  tick = setInterval(() => {
    if (c < rec[2]) c++;
    refresh();
    check();
    if (c >= rec[2]) stop();
  }, 1000 / speed);
}
function notify(t, test = false) {
  if (prefs.sound)
    try {
      const audio = new AudioContext(),
        o = audio.createOscillator(),
        g = audio.createGain();
      g.gain.value = 0.05;
      o.connect(g);
      g.connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.15);
      o.onended = () => audio.close();
    } catch {}
  if (
    (test || prefs.notify) &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    try {
      new Notification("PrognosAI · Simulation", {
        body: t,
        tag: "prognos-event",
      });
      if (test)
        toast("Notification requested. Check your system notification center.");
    } catch {
      toast("System notifications unavailable. In-app alerts are active.");
    }
  } else if (test) toast("Enable browser notifications first.");
}
function addEvent(level, text, k) {
  if (log.some((x) => x.key === k)) return;
  log.unshift({
    key: k,
    s: ds,
    u: id,
    c,
    level,
    text,
    time: new Date().toISOString(),
    ack: null,
  });
  save("events", log);
  $("[data-act=bell]")?.classList.add("unread");
  if (level > 0) {
    toast(code(id) + " · " + text);
    notify(eng() + " · " + text);
  }
}
function check() {
  let now = risk(rul()),
    prev = risk(cycle(Math.max(1, c - 1))[24]);
  if (now || prev) {
    let a = c;
    while (a > 1 && risk(cycle(a - 1)[24]) === now) a--;
    addEvent(
      now,
      (now ? levels[now] : "Recovered") +
        " · " +
        f(rul()) +
        " cycles remaining",
      key() + "-life-" + a,
    );
  }
  const anomaly = shifts();
  if (anomaly.length)
    addEvent(
      1,
      "Regime shift · S" +
        (anomaly[0] + 1) +
        " at " +
        signed(z(anomaly[0])) +
        " σ",
      key() + "-shift-" + anomaly[0] + "-" + Math.floor(c / 10),
    );
}
function alerts() {
  let rows = log.filter(
    (x) =>
      alertFilter === "All" ||
      (alertFilter === "Open" && !x.ack) ||
      (alertFilter === "Acknowledged" && x.ack) ||
      levels[x.level] === alertFilter,
  );
  return `<article><div class="row between"><h2>Replay events · ${log.filter((x) => !x.ack).length} open</h2><div class="row">${btn("settings", "Notifications", "bell")}${btn("alertsCSV", "Log", "download")}</div></div>
<p>Events are saved on this device as you replay or select an engine. Try a recorded warning or critical case to test the workflow.</p>
<div class="row">${select(
    "af",
    ["Open", "All", "Acknowledged", "Warning", "Critical"].map((x) => [x, x]),
    alertFilter,
    "Alert filter",
  )}${btn("all", "Acknowledge visible", "circle-check")}${btn("case:1", "Warning example")}${btn("case:2", "Critical example")}</div>
${
  rows.length
    ? grid(
        ["Engine", "Cycle", "Event", "Detected", "Status"],
        rows.map((x) => [
          btn("event:" + log.indexOf(x), x.s + " / " + code(x.u), "", "flat"),
          x.c,
          `<span class="level${x.level}">${escapeHTML(x.text)}</span>`,
          new Date(x.time).toLocaleString(),
          x.ack
            ? "Acknowledged · " + new Date(x.ack).toLocaleString()
            : btn("ack:" + log.indexOf(x), "Acknowledge"),
        ]),
      )
    : "<p>No events in this view.</p>"
}</article>
<article><div class="row between"><h2>Review planner</h2>${btn("plan:" + id, "Schedule " + code(id), "calendar", "primary")}</div><p>Personal review reminders for the simulation, stored in this browser. Due dates are checked while the dashboard is open.</p>${
    plans.length
      ? grid(
          ["Dataset", "Engine", "Review date", "Status", "Action"],
          plans.map((x, i) => [
            x.s,
            code(x.u),
            x.date,
            x.done
              ? "Completed " + x.done.slice(0, 10)
              : x.date <= today()
                ? "Due"
                : "Planned",
            btn("done:" + i, x.done ? "Reopen" : "Complete"),
          ]),
        )
      : "<small>No reviews scheduled.</small>"
  }</article>`;
}
function today() {
  let t = new Date();
  return new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function due() {
  for (const x of plans)
    if (!x.done && !x.sent && x.date <= today()) {
      x.sent = true;
      save("tasks", plans);
      let body = "Review due · " + x.s + " / " + code(x.u);
      toast(body);
      notify(body);
    }
}

function explain() {
  const v = metrics(m.engines);
  modal(
    "Inside the prediction",
    `<p>${eng()} · Cycle ${c} · <b>${f(rul(), 2)} cycles remaining</b></p>
<p>The GRU reads 30 cycles with zero padding for shorter sequences. Up to 20 cycles is critical, above 20 through 50 is warning, and above 50 is healthy.</p>
<h3>Final cycle ${rec[2]} · Sensitivity</h3><p>Final estimate minus the estimate after replacing one sensor with its regime mean. This tests sensitivity and cannot identify a mechanical fault.</p>
${grid(
  ["Channel", "Change in cycles"],
  m.impact[id - 1].map(([j, v]) => [names[j], signed(v)]),
)}<p>Across ${ds}, 90% of endpoint errors were within ${f(v.p90)} cycles. This is a historical statistic, not an individual confidence interval.</p>${btn("analytics", "Model evaluation", "chart-no-axes-combined")}`,
  );
}
function settings() {
  modal(
    "Settings",
    `<p>Desktop alerts require permission and an open page.</p>
<div class="row">${btn("enable", prefs.notify ? "Disable notifications" : "Enable notifications", "bell")}${btn("test", "Send test")}${btn("sound", prefs.sound ? "Mute sound" : "Enable sound", prefs.sound ? "volume-2" : "volume-x")}</div><p><span id="message" role="status"></span>Browser permission · ${"Notification" in window ? Notification.permission : "unavailable"}</p><h3>Display</h3><div class="row">${btn("theme", prefs.light ? "Dark mode" : "Light mode", "sun")}${btn("screen", "Toggle fullscreen", "maximize")}</div>`,
  );
}
function report() {
  modal(
    "Engine report",
    `<h3>${eng()} · Cycle ${c} / ${rec[2]}</h3><p>NASA C-MAPSS simulation · ${m.public ? "Smoothed readings" : "Recorded readings"} · PrognosAI 4.0</p>
<div class="row">${badge(risk(rul()))}<strong>${f(rul(), 2)} estimated cycles remaining</strong></div>
<p>Final GRU estimate · ${f(rec[3], 2)} vs ${rec[4]} actual. Dataset RMSE · ${f(metrics(m.engines).rmse, 2)} cycles.</p>
<div class="row noPrint">${btn("print", "Print / Save PDF", "printer", "primary")}${btn("telemetry", "Cycle data", "download")}${btn("summary", "Summary CSV", "download")}</div>
${grid(
  ["Sensor", "Value", "Regime shift"],
  names.map((n, i) => [
    i + 1 + ". " + n,
    f(cycle()[i + 3], 4) + " " + units[i],
    m.sd[cycle()[25]][i] < 0.0001 ? "Flat" : signed(z(i)) + " σ",
  ]),
)}<p>Educational replay only. Never use for aircraft operations.</p>`,
  );
}
function answer(q) {
  let a = q.toLowerCase(),
    best = m.engines.slice().sort((x, y) => x[3] - y[3]),
    v = metrics(m.engines);
  if (/prior|first|fleet|most|worst/.test(a))
    return (
      ds +
      " has " +
      best.filter((x) => x[3] <= 20).length +
      " critical estimates. Lowest: " +
      best
        .slice(0, 3)
        .map((x) => code(x[0]) + " (" + f(x[3]) + ")")
        .join(", ") +
      " cycles."
    );
  if (/error|accura|recall|performance|metric/.test(a))
    return (
      ds +
      " endpoint RMSE is " +
      f(v.rmse, 2) +
      " cycles. The GRU identified " +
      v.matrix[2][2] +
      " of " +
      sum(v.matrix[2]) +
      " critical engines."
    );
  if (/why|influ|driver|explain/.test(a)) {
    let [j, d] = m.impact[id - 1][0];
    return (
      "At the final cycle, replacing " +
      names[j].toLowerCase() +
      " with its regime mean moved the estimate from " +
      f(rec[3]) +
      " to " +
      f(rec[3] - d) +
      " cycles. This was the largest single-channel effect."
    );
  }
  if (/sensor|shift|unusual|anomal/.test(a)) {
    let s = shifts();
    return s.length
      ? "Channels at least four standard deviations from the training regime mean: " +
          s.map((j) => names[j] + " (" + signed(z(j)) + " σ)").join(", ")
      : "No active channel is four or more standard deviations from its training regime mean.";
  }
  if (/status|life|rul|health|summar|risk|alert/.test(a))
    return (
      eng() +
      " at cycle " +
      c +
      ": " +
      f(rul()) +
      " cycles remaining, " +
      levels[risk(rul())].toLowerCase() +
      ". " +
      log.filter((x) => !x.ack && x.s === ds && x.u === id).length +
      " open events for this engine."
    );
  return "Ask about status, fleet priority, unusual sensors, model drivers or accuracy.";
}
function assistant() {
  modal(
    "Ask PrognosAI",
    `<p>${eng()} · Local, rule-based answers from the current model results.</p><div class="row">${["Engine status", "Fleet priority", "Unusual sensors", "Top driver", "Model accuracy"].map((v, i) => btn("prompt:" + i, v)).join("")}</div><p id="answer" role="status">${answer("status")}</p><form id="question" class="row"><input required aria-label="Ask a question" placeholder="Ask about this engine…"><button>Ask</button></form>`,
  );
  $("#question").onsubmit = (e) => {
    e.preventDefault();
    $("#answer").textContent = answer($("#question input").value);
  };
}
function download(name, rows) {
  const csv = rows
    .map((r) =>
      r
        .map((x) =>
          String(x ?? "")
            .replaceAll(",", " ")
            .replace(/[\r\n]/g, " "),
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = ds + "-" + name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function go(name) {
  $("dialog").close();
  if (location.hash === "#" + name) render();
  else location.hash = name;
  scrollTo(0, 0);
}
async function action(a, b, target) {
  let n = Number(b),
    d = $("dialog");
  switch (a) {
    case "play":
      play();
      break;
    case "reset":
      stop();
      c = 1;
      refresh();
      break;
    case "expand":
      $(".visual").classList.toggle("big");
      break;
    case "screen":
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        toast("Fullscreen unavailable.");
      }
      break;
    case "retry":
      location.reload();
      break;
    case "theme":
      prefs.light = !prefs.light;
      save("preferences", prefs);
      header();
      if (d.open) settings();
      break;
    case "settings":
      settings();
      break;
    case "sound":
      prefs.sound = !prefs.sound;
      save("preferences", prefs);
      settings();
      break;
    case "test":
      notify("Test alert · " + eng(), true);
      break;
    case "enable":
      if (!("Notification" in window) || !isSecureContext) {
        toast("Notifications need a supported browser and HTTPS or localhost.");
        break;
      }
      try {
        prefs.notify =
          !prefs.notify &&
          (await Notification.requestPermission()) === "granted";
        save("preferences", prefs);
        settings();
      } catch {
        toast("Browser permissions blocked.");
      }
      break;
    case "ask":
      assistant();
      break;
    case "prompt":
      $("#answer").textContent = answer(target.textContent);
      break;
    case "explain":
      explain();
      break;
    case "analytics":
      go("Analytics");
      break;
    case "report":
      report();
      break;
    case "print":
      window.print();
      break;
    case "fleet":
      filter = b ? +b : -1;
      go("Fleet");
      break;
    case "filter":
      filter = n;
      render();
      break;
    case "open":
      await load(ds, n, "Overview");
      scrollTo(0, 0);
      break;
    case "part":
      modal(
        names[n],
        `<p>Sensor ${n + 1} · Cycle ${c}</p><h2>${f(cycle()[n + 3], 3)} ${units[n]}</h2>${spark(series(n + 3, Math.max(1, c - 60)), "var(--cyan)")}<p>Component markers are illustrative.</p>${btn("sensor:" + n, "Open channel", "activity", "primary")}`,
      );
      break;
    case "sensor":
      sensor = n;
      other = -1;
      go("Sensors");
      break;
    case "pick":
      sensor = n;
      if (other === sensor) other = -1;
      refresh();
      $("#plot").scrollIntoView({ block: "center" });
      break;
    case "bell":
      alertFilter = "Open";
      go("Alerts");
      break;
    case "event": {
      const x = log[n];
      await load(x.s, x.u, "Overview");
      c = x.c;
      refresh();
      scrollTo(0, 0);
      break;
    }
    case "case": {
      let r =
        m.engines.find(
          (e) =>
            risk(e[3]) === n &&
            !log.some((x) => x.u === e[0] && x.s === ds && x.level === n),
        ) || m.engines.find((e) => risk(e[3]) === n);
      await load(ds, r[0], "Overview");
      scrollTo(0, 0);
      break;
    }
    case "all":
    case "ack": {
      let ids =
        a === "all"
          ? [...document.querySelectorAll('[data-act^="ack:"]')].map(
              (e) => +e.dataset.act.split(":")[1],
            )
          : [n];
      for (let i of ids) log[i].ack = new Date().toISOString();
      save("events", log);
      render();
      toast(ids.length + " acknowledged");
      break;
    }
    case "plan":
      modal(
        "Schedule a review",
        `<p>${ds} / ${code(n)} · Simulation only</p><div class="row"><input aria-label="Review date" type="date" min="${today()}" value="${today()}" id="date">${btn("add:" + n, "Schedule", "calendar", "primary")}</div>`,
      );
      break;
    case "add": {
      let date = $("#date").value;
      if (!date || !$("#date").reportValidity()) break;
      if (
        !plans.some(
          (x) => !x.done && x.s === ds && x.u === n && x.date === date,
        )
      )
        plans.unshift({ s: ds, u: n, date });
      save("tasks", plans);
      go("Alerts");
      due();
      break;
    }
    case "done":
      plans[n].done = plans[n].done ? null : new Date().toISOString();
      plans[n].sent = false;
      save("tasks", plans);
      render();
      break;
    case "sample":
    case "telemetry": {
      let rows = [a === "sample" ? schema : [...schema, "GRU_RUL", "status"]],
        start = a === "sample" ? Math.max(1, rec[2] - 29) : 1,
        end = a === "sample" ? rec[2] : c;
      for (let i = start; i <= end; i++) {
        let t = cycle(i);
        rows.push([
          id,
          i,
          ...t.slice(0, 24),
          ...(a === "sample" ? [] : [t[24], levels[risk(t[24])]]),
        ]);
      }
      download(code(id) + "-" + a, rows);
      break;
    }
    case "summary":
      download(code(id), [
        [
          "dataset",
          "engine",
          "cycle",
          "predicted_RUL",
          "status",
          "endpoint_prediction",
          "endpoint_actual",
        ],
        [ds, id, c, rul(), levels[risk(rul())], rec[3], rec[4]],
      ]);
      break;
    case "fleetCSV":
      download("fleet", [
        ["engine", "cycle", "predicted_RUL", "actual_RUL", "status"],
        ...filtered().map(([u, a, n, p, y]) => [u, n, p, y, levels[risk(p)]]),
      ]);
      break;
    case "metrics":
      download("all-models", [
        [
          "dataset",
          "engines",
          "RMSE",
          "MAE",
          "critical_precision_pct",
          "critical_recall_pct",
        ],
        ...sets.map((s) => {
          let r = db[s].engines,
            v = metrics(r);
          return [s, r.length, v.rmse, v.mae, v.precision, v.recall];
        }),
      ]);
      break;
    case "alertsCSV":
      download("all-alerts", [
        [
          "dataset",
          "unit",
          "cycle",
          "severity",
          "event",
          "detected_utc",
          "acknowledged_utc",
        ],
        ...log.map((x) => [
          x.s,
          x.u,
          x.c,
          levels[x.level],
          x.text,
          x.time,
          x.ack,
        ]),
      ]);
      break;
    case "about":
      modal(
        "Data & methodology",
        `<p>PrognosAI 4.0 · Jayanth K C and the original PrognosAI team. Rebuilt with AI assistance. Engine art is illustrative.</p>
<p>NASA C-MAPSS provides simulated turbofan degradation histories. This educational tool does not monitor live aircraft. Do not use it for operational decisions.</p>
<p>${m.public ? "Public charts average up to three trailing observations from the same regime. Settings show regime centers." : "Local charts use test readings at float32 precision."} Estimates use original raw windows. A four-sigma deviation is an exploratory signal. Flat baselines are excluded.</p>
<p>Two GRU layers with 64 and 32 units and a 16-unit dense layer predict remaining cycles. FD002 and FD004 have six operating regimes. Endpoint labels are uncapped. Earlier cycles lack independent evaluation.</p><p>Alerts and dates stay in this browser. CSV analysis is local. Notifications depend on OS settings and an open page.</p>
<a href="https://data.nasa.gov/dataset/cmapss-jet-engine-simulated-data" target="_blank" rel="noopener">NASA dataset</a> · <a href="https://github.com/jayanthkc262-byte" target="_blank" rel="noopener">GitHub profile</a>`,
      );
      break;
  }
}
document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-act]");
  if (b) {
    let [a, n] = b.dataset.act.split(":");
    action(a, n, b);
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "slider") {
    stop();
    c = +e.target.value;
    refresh();
  }
  if (e.target.id === "search") table();
});
document.addEventListener("change", async (e) => {
  let t = e.target,
    v = t.value;
  switch (t.id) {
    case "engine":
      load(ds, +v);
      break;
    case "dataset":
      load(v, 1);
      break;
    case "speed":
      speed = +v;
      if (tick) {
        stop();
        play();
      }
      break;
    case "slider":
      check();
      break;
    case "range":
      range = +v;
      plot();
      break;
    case "sensor":
      sensor = +v;
      if (sensor === other) other = -1;
      refresh();
      break;
    case "other":
      other = +v === sensor ? -1 : +v;
      refresh();
      break;
    case "sort":
      sort = v;
      table();
      break;
    case "af":
      alertFilter = v;
      render();
      break;
    case "csv": {
      const out = $("#result"),
        file = t.files[0],
        model = m;
      if (!file) return;
      try {
        if (file.size > 2 * 1024 * 1024)
          throw Error("Please select a file under 2 MB.");
        let y = scoreCSV(await file.text(), model);
        out.textContent =
          "XGBoost · " + f(y, 2) + " estimated cycles · " + levels[risk(y)];
      } catch (err) {
        out.textContent = err.message;
      }
      break;
    }
  }
});
window.onhashchange = () => {
  render();
  scrollTo(0, 0);
};
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $(".big")?.classList.remove("big");
});
setInterval(due, 60000);
due();
boot();
