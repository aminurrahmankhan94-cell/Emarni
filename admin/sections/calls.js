// Call management: active signalling rooms and call history metadata. No audio/video is stored.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, confirmDialog, ago, fmtTime } from "../ui.js";
import { WatcherSet, uidIndex } from "../data.js";

export const title = "Calls management";
export const sub = "WebRTC signalling state and call history metadata only.";

const watchers = new WatcherSet();
let rooms = [], history = [], directory = {};

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`
    <button class="btn sm ghost" id="callPrune">${icon("trash")}Prune stale rooms</button>
    <button class="btn sm ghost" id="callRefresh">${icon("undo")}Refresh</button>`);
  $("#callRefresh").addEventListener("click", () => ctx.remount());
  $("#callPrune").addEventListener("click", async () => {
    if (await confirmDialog({ title: "Prune stale call rooms?", message: "Empty signalling records older than 24 hours are removed. Active calls are untouched.", okText: "Prune" })) {
      const removed = await fb.pruneStaleCallRooms().catch(e => { toast(e.message); return 0; });
      toast(`Pruned ${removed} stale record(s)`);
    }
  });
  watchers.add(fb.watchCallRooms(r => { rooms = r; render(); }));
  watchers.add(fb.watchCallHistory(h => { history = h; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
}

function render() {
  const view = $("#view");
  const active = rooms.filter(r => Object.keys(r.participants || {}).length > 0);
  const by = uidIndex(directory);
  const name = uid => by[uid]?.displayName || uid?.slice(0, 8) || "—";
  view.innerHTML = `
    <div class="stat-grid small">
      <div class="stat"><div class="stat-top"><span>Active signalling rooms</span>${icon("phone")}</div><b>${active.length}</b><small>peers connected directly (P2P)</small></div>
      <div class="stat"><div class="stat-top"><span>History records</span>${icon("line")}</div><b>${history.length}</b><small>metadata only; audio/video never uploaded</small></div>
    </div>
    <div class="banner-note">${icon("shield")} Calls use peer-to-peer WebRTC. This console shows invitation/signalling state and timestamps; there is no call recording and no media in the database.</div>
    <div class="card"><h3>${icon("phone")}Active rooms</h3><div id="activeCalls"></div></div>
    <div class="card"><h3>${icon("line")}Call history</h3><div id="historyTable"></div></div>`;

  table($("#activeCalls"), {
    rows: active,
    empty: "No active calls right now.",
    columns: [
      { label: "Room", render: r => `<small class="mono">${esc(r.id.slice(0, 10))}</small>` },
      { label: "Type", render: r => `<span class="pill">${esc(r.type || "audio")}</span>` },
      { label: "Participants", render: r => Object.keys(r.participants || {}).map(name).join(", ") },
      { label: "Started", render: r => ago(r.createdAt) }
    ]
  });
  table($("#historyTable"), {
    rows: history.slice(0, 200),
    empty: "No completed call records yet.",
    columns: [
      { label: "Type", render: r => `<span class="pill">${esc(r.type || "audio")}</span>` },
      { label: "Participants", render: r => esc((r.participantNames || Object.keys(r.participants || {}).map(name).join(", "))) },
      { label: "Started", render: r => fmtTime(r.startedAt) },
      { label: "Duration", render: r => r.durationSec ? `${Math.round(r.durationSec / 60)}m ${r.durationSec % 60}s` : "—" },
      { label: "Status", render: r => `<span class="st ${r.ok === false ? "bad" : "ok"}">${esc(r.status || (r.ok === false ? "failed" : "ended"))}</span>` }
    ]
  });
}
