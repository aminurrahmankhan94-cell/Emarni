// Reports & moderation center: queue, evidence review, dispositions and internal notes.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, openDialog, askText, ago } from "../ui.js";
import { WatcherSet, uidIndex } from "../data.js";

export const title = "Reports & moderation";
export const sub = "User, message, post, comment, group and advertisement reports.";

const watchers = new WatcherSet();
let reports = [], directory = [], filter = "open", query = "";
const STATUS_LABEL = { open: "Open", under_review: "Under review", resolved: "Resolved", dismissed: "Dismissed" };

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 8);
  setActions(`<button class="btn sm ghost" id="repRefresh">${icon("undo")}Refresh</button>`);
  $("#repRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchAllReports(r => { reports = r; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
}

function visible() {
  return reports.filter(r => {
    if (filter !== "all" && (filter === "open" ? !(r.status === "open" || r.status === "under_review") : r.status !== filter)) return false;
    if (!query) return true;
    return `${r.type || ""} ${r.reason || ""} ${r.messageText || ""} ${r.reportedUid || ""} ${r.reporterUid || ""}`.toLowerCase().includes(query);
  }).sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
}

function render() {
  const view = $("#view");
  const by = uidIndex(directory);
  const counts = s => reports.filter(r => (s === "open" ? r.status === "open" || r.status === "under_review" : r.status === s)).length;
  const chips = [["open", `Open (${counts("open")})`], ["under_review", `Review (${counts("under_review")})`], ["resolved", `Resolved (${counts("resolved")})`], ["dismissed", `Dismissed (${counts("dismissed")})`], ["all", "All"]];
  view.innerHTML = `
    <div class="card filter-bar">
      <div class="chip-row">${chips.map(([k, l]) => `<button class="chip ${filter === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}</div>
      <input id="repSearch" type="search" placeholder="Search type, reason or user UID" value="${esc(query)}">
    </div>
    <div class="card" id="repTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#repSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#repTable"), {
    rows: visible(),
    empty: "No reports in this queue.",
    columns: [
      { label: "Type", render: r => `<span class="pill">${esc(r.type || "report")}</span>` },
      { label: "Reason", render: r => `<div class="cell-main"><b>${esc(r.reason || "Reported content")}</b><small>${esc((r.messageText || "").slice(0, 80))}</small></div>` },
      { label: "Reporter", render: r => esc(by[r.reporterUid]?.displayName || r.reporterUid?.slice(0, 8) || "—") },
      { label: "Reported", render: r => esc(by[r.reportedUid]?.displayName || r.reportedUid?.slice(0, 8) || "—") },
      { label: "Status", render: r => `<span class="st ${r.status === "resolved" ? "ok" : r.status === "dismissed" ? "" : "warn"}">${STATUS_LABEL[r.status] || "Open"}</span>` },
      { label: "Received", render: r => ago(r.createdAt) }
    ],
    actions: [{ act: "open", label: "Review", icon: "search" }],
    onAction: (act, r) => { if (act === "open") review(r); }
  });
}

function review(r) {
  const by = uidIndex(directory);
  const notes = (r.notes || []).map(n => `<div class="report-note"><small>${esc(n.by || "admin")} · ${ago(n.at)}</small><p>${esc(n.text)}</p></div>`).join("");
  openDialog({
    title: `Report · ${r.type || "content"}`,
    body: `
      <div class="detail-grid">
        <div class="d"><small>Status</small><b>${STATUS_LABEL[r.status] || "Open"}</b></div>
        <div class="d"><small>Target ID</small><b class="mono">${esc(r.targetId || "—")}</b></div>
        <div class="d"><small>Reporter</small><b>${esc(by[r.reporterUid]?.displayName || r.reporterUid || "—")}</b></div>
        <div class="d"><small>Reported user</small><b>${esc(by[r.reportedUid]?.displayName || r.reportedUid || "—")}</b></div>
        <div class="d"><small>Reason</small><b>${esc(r.reason || "—")}</b></div>
        <div class="d"><small>Received</small><b>${ago(r.createdAt)}</b></div>
      </div>
      ${r.messageText ? `<div class="text-area"><b>Reported text:</b><br>${esc(r.messageText)}</div>` : ""}
      <h3 style="font-size:12px;color:var(--ad-muted)">Internal notes</h3>
      ${notes || "<small class='hint'>No internal notes yet.</small>"}`,
    actions: [
      { label: "Under review", ghost: true, onClick: close => set(r, "under_review", close) },
      { label: "Resolve", onClick: close => set(r, "resolved", close) },
      { label: "Dismiss", ghost: true, onClick: close => set(r, "dismissed", close) },
      { label: "Add note", ghost: true, onClick: async close => {
          const text = await askText({ title: "Internal moderation note", placeholder: "Note only visible to administrators", okText: "Save note" });
          if (text != null) { await fb.addReportNote(r.id, text).catch(e => toast(e.message)); close(); }
        } },
      { label: "Close", ghost: true, onClick: close => close() }
    ]
  });
}

async function set(r, status, close) {
  await fb.setReportStatus(r.id, status).catch(e => toast(e.message));
  toast(`Report marked ${status.replace("_", " ")}`);
  close();
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
