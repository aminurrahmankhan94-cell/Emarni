// Data helpers: watcher lifecycle, date aggregation, and export utilities for admin sections.
import * as fb from "../firebase.js";

export class WatcherSet {
  constructor() { this.off = []; }
  add(off) { if (typeof off === "function") this.off.push(off); }
  clear() { this.off.forEach(off => { try { off(); } catch { /* ignore */ } }); this.off = []; }
}

// userDirectory is keyed by Emarni ID; build a UID -> record index for admin lookups.
export function uidIndex(directory = {}) {
  const out = {};
  Object.values(directory).forEach(p => { if (p?.uid) out[p.uid] = p; });
  return out;
}

export const dayKey = ts => {
  const d = new Date(Number(ts) || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const daysAgoKey = n => {
  const d = new Date(Date.now() - n * 86400000);
  return dayKey(d.getTime());
};

// Labels for the last N days, oldest first.
export function dayLabels(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000);
    out.push(d.toLocaleDateString([], { day: "numeric", month: "short" }));
  }
  return out;
}

// Counts of list items per day for the last N days, using field (timestamp).
export function seriesByDay(list, field = "createdAt", n = 14) {
  const labels = dayLabels(n);
  const map = new Map(labels.map((_, i) => [daysAgoKey(n - 1 - i), 0]));
  list.forEach(item => {
    const k = dayKey(item[field]);
    if (map.has(k)) map.set(k, map.get(k) + 1);
  });
  return { labels, values: Array.from(map.values()) };
}

export function countInRange(list, field, days) {
  const cutoff = Date.now() - days * 86400000;
  return list.filter(item => Number(item[field]) >= cutoff).length;
}

export function groupCount(list, field) {
  const out = {};
  list.forEach(item => {
    const k = item[field] || "unknown";
    out[k] = (out[k] || 0) + 1;
  });
  return out;
}

// One-shot child count via shallow read where supported; falls back to full length.
export async function pathCount(path) {
  try {
    const snap = await fb.get(fb.ref(fb.db, path));
    return snap.exists() ? snap.size : 0;
  } catch {
    return 0;
  }
}

export async function pathList(path) {
  try {
    const snap = await fb.get(fb.ref(fb.db, path));
    const out = [];
    snap?.forEach(c => out.push({ id: c.key, ...c.val() }));
    return out;
  } catch {
    return [];
  }
}

// Export CSV (fields from rows; never includes passwords/tokens).
export function downloadCSV(filename, rows, columns) {
  const head = columns.map(c => `"${c.label}"`).join(",");
  const lines = rows.map(r => columns.map(c => {
    const v = c.value ? c.value(r) : r[c.key];
    return `"${String(v ?? "").replace(/"/g, '""')}"`;
  }).join(","));
  const blob = new Blob([[head, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  triggerDownload(blob, filename);
}

export function downloadJSON(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  triggerDownload(blob, filename);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
