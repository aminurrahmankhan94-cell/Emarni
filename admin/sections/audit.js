// Admin activity & audit logs: immutable action stream with filtering and CSV export.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, ago, fmtTime } from "../ui.js";
import { WatcherSet, downloadCSV } from "../data.js";

export const title = "Admin activity & audit logs";
export const sub = "Every privileged action recorded with admin UID, target and result.";

const watchers = new WatcherSet();
let logs = [], query = "", filter = "all";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 8);
  setActions(`<button class="btn sm ghost" id="auditCSV">${icon("send")}Export CSV</button>`);
  $("#auditCSV").addEventListener("click", () => {
    downloadCSV("emarni-audit-logs.csv", visible(), [
      { key: "at", label: "Timestamp", value: r => fmtTime(r.at || r.createdAt) },
      { key: "adminUid", label: "Admin UID" }, { key: "action", label: "Action" },
      { key: "targetId", label: "Target" }, { key: "status", label: "Result" }
    ]);
    toast("Audit CSV exported");
  });
  watchers.add(fb.watchAdminAudit(l => { logs = l; render(); }));
}

function visible() {
  return logs.filter(l => {
    if (filter !== "all" && l.action !== filter) return false;
    if (!query) return true;
    return `${l.action || ""} ${l.targetId || ""} ${l.by || ""}`.toLowerCase().includes(query);
  }).sort((a, b) => Number(b.at || b.createdAt || 0) - Number(a.at || a.createdAt || 0));
}

function render() {
  const view = $("#view");
  const actions = [...new Set(logs.map(l => l.action))].slice(0, 12);
  view.innerHTML = `
    <div class="card filter-bar">
      <div class="chip-row">
        <button class="chip ${filter === "all" ? "on" : ""}" data-f="all">All</button>
        ${actions.map(a => `<button class="chip ${filter === a ? "on" : ""}" data-f="${esc(a)}">${esc(a.replace(/_/g, " "))}</button>`).join("")}
      </div>
      <input id="auditSearch" type="search" placeholder="Search action, target or admin UID" value="${esc(query)}">
    </div>
    <div class="card" id="auditTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#auditSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#auditTable"), {
    rows: visible().slice(0, 300),
    empty: "No audit entries yet. Logins and privileged actions appear here.",
    columns: [
      { label: "Time", render: l => fmtTime(l.at || l.createdAt) },
      { label: "Action", render: l => `<span class="pill">${esc(l.action)}</span>` },
      { label: "Admin", render: l => `<small class="mono">${esc(l.adminUid || "system").slice(0, 12)}</small>` },
      { label: "Target", render: l => `<small class="mono">${esc(l.targetId || "—")}</small>` },
      { label: "Result", render: l => l.status === "failed" ? `<span class="st bad">Failed</span>` : `<span class="st ok">Success</span>` },
      { label: "Details", render: l => `<small>${esc(JSON.stringify(l.metadata || {})).slice(0, 90)}</small>` }
    ]
  });
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
