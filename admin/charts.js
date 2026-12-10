// Lightweight SVG charts for the admin dashboard (no external libraries, GitHub Pages safe).
const NS = "http://www.w3.org/2000/svg";

function el(name, attrs = {}) {
  const node = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
}

// lineChart(container, { labels, series:[{name,color,values}], height })
export function lineChart(container, { labels = [], series = [], height = 220 }) {
  container.innerHTML = "";
  if (!labels.length) { empty(container, "Not enough data yet"); return; }
  const W = 640, H = height, pad = { l: 34, r: 10, t: 12, b: 26 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const x = i => pad.l + (labels.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (labels.length - 1));
  const y = v => H - pad.b - (v / max) * (H - pad.t - pad.b);
  for (let g = 0; g <= 4; g += 1) {
    const gy = pad.t + (g * (H - pad.t - pad.b)) / 4;
    svg.appendChild(el("line", { x1: pad.l, x2: W - pad.r, y1: gy, y2: gy, stroke: "var(--ad-line)", "stroke-width": 1 }));
    const txt = el("text", { x: pad.l - 6, y: gy + 3, "text-anchor": "end", "font-size": 9, fill: "var(--ad-muted)" });
    txt.textContent = Math.round((max * (4 - g)) / 4);
    svg.appendChild(txt);
  }
  const step = Math.ceil(labels.length / 7);
  labels.forEach((label, i) => {
    if (i % step) return;
    const t = el("text", { x: x(i), y: H - 8, "text-anchor": "middle", "font-size": 9, fill: "var(--ad-muted)" });
    t.textContent = label;
    svg.appendChild(t);
  });
  series.forEach(s => {
    const d = s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    svg.appendChild(el("path", { d, fill: "none", stroke: s.color || "#ef4444", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    s.values.forEach((v, i) => svg.appendChild(el("circle", { cx: x(i), cy: y(v), r: 2.4, fill: s.color || "#ef4444" })));
  });
  container.appendChild(svg);
}

export function barChart(container, { labels = [], values = [], color = "#ef4444", height = 220 }) {
  container.innerHTML = "";
  if (!labels.length) { empty(container, "Not enough data yet"); return; }
  const W = 640, H = height, pad = { l: 34, r: 10, t: 12, b: 26 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  const max = Math.max(1, ...values);
  const bw = (W - pad.l - pad.r) / labels.length;
  values.forEach((v, i) => {
    const bh = (v / max) * (H - pad.t - pad.b);
    svg.appendChild(el("rect", {
      x: pad.l + i * bw + bw * 0.18, y: H - pad.b - bh, width: bw * 0.64, height: bh,
      rx: 4, fill: color, opacity: 0.9
    }));
    if (i % Math.ceil(labels.length / 7) === 0) {
      const t = el("text", { x: pad.l + i * bw + bw / 2, y: H - 8, "text-anchor": "middle", "font-size": 9, fill: "var(--ad-muted)" });
      t.textContent = labels[i];
      svg.appendChild(t);
    }
  });
  container.appendChild(svg);
}

export function donut(container, items = [], size = 160) {
  container.innerHTML = "";
  const total = items.reduce((s, i) => s + Number(i.value || 0), 0);
  if (!total) { empty(container, "No data yet"); return; }
  const svg = el("svg", { viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: "img" });
  const cx = size / 2, cy = size / 2, r = size / 2 - 14, stroke = 22;
  let angle = -Math.PI / 2;
  items.forEach(item => {
    const frac = item.value / total;
    const arc = frac * Math.PI * 2;
    const large = arc > Math.PI ? 1 : 0;
    const x2 = cx + r * Math.cos(angle + arc);
    const y2 = cy + r * Math.sin(angle + arc);
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    svg.appendChild(el("path", {
      d: `M${x1},${y1} A${r},${r} 0 ${large} 1 ${x2},${y2}`,
      fill: "none", stroke: item.color || "#ef4444", "stroke-width": stroke, "stroke-linecap": "butt"
    }));
    angle += arc;
  });
  const center = el("text", { x: cx, y: cy - 2, "text-anchor": "middle", "font-size": 20, "font-weight": 700, fill: "var(--ad-text)" });
  center.textContent = total;
  const sub = el("text", { x: cx, y: cy + 15, "text-anchor": "middle", "font-size": 9, fill: "var(--ad-muted)" });
  sub.textContent = "total";
  svg.appendChild(center); svg.appendChild(sub);
  container.appendChild(svg);
}

function empty(container, text) {
  container.innerHTML = `<div class="empty-state"><small>${text}</small></div>`;
}
