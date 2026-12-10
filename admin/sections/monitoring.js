// System monitoring: live health checks, service status and current platform alerts.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, skeleton } from "../ui.js";
import { WatcherSet, pathList } from "../data.js";

export const title = "System monitoring";
export const sub = "Service health, connectivity and current platform alerts.";

const watchers = new WatcherSet();
let directory = {}, reports = [], moderation = {}, rooms = [];
let online = navigator.onLine;

export function unmount() { watchers.clear(); window.removeEventListener("online", sync); window.removeEventListener("offline", sync); }
function sync() { online = navigator.onLine; render(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 5);
  setActions(`<button class="btn sm ghost" id="monHealth">${icon("shield")}Run health check</button>`);
  $("#monHealth").addEventListener("click", runChecks);
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
  watchers.add(fb.watchAllReports(r => { reports = r; render(); }));
  watchers.add(fb.watchModeration(m => { moderation = m; render(); }));
  watchers.add(fb.watchCallRooms(r => { rooms = r; render(); }));
  window.addEventListener("online", sync);
  window.addEventListener("offline", sync);
  render();
}

async function runChecks() {
  toast("Running database round-trip checks…");
  const rows = await fb.runHealthCheck().catch(e => [{ name: "Health check", ok: false, message: e.message }]);
  $("#healthRows").innerHTML = rows.map(r => `
    <div class="health-row ${r.ok ? "ok" : "bad"}">${icon(r.ok ? "check" : "x")}<div><b>${esc(r.name)}</b><small>${esc(r.message)}</small></div></div>`).join("");
}

function render() {
  const view = $("#view");
  const openReports = reports.filter(r => r.status === "open" || r.status === "under_review").length;
  const suspended = Object.values(moderation).filter(m => m.state === "suspended").length;
  const stale = rooms.filter(r => !Object.keys(r.participants || {}).length).length;
  view.innerHTML = `
    <div class="stat-grid small">
      <div class="stat"><div class="stat-top"><span>Connection</span>${icon("device")}</div><b>${online ? "Online" : "Offline"}</b><small>${online ? "Realtime listeners active" : "Check your network"}</small></div>
      <div class="stat"><div class="stat-top"><span>Open reports</span>${icon("flag")}</div><b>${openReports}</b><small>awaiting moderation</small></div>
      <div class="stat"><div class="stat-top"><span>Suspended accounts</span>${icon("shield")}</div><b>${suspended}</b><small>restorable</small></div>
      <div class="stat"><div class="stat-top"><span>Stale call records</span>${icon("phone")}</div><b>${stale}</b><small>see Calls page to prune</small></div>
    </div>
    <div class="two-col">
      <div class="card">
        <h3>${icon("shield")}Health checks</h3>
        <p class="hint">Checks perform a small authenticated read/write round trip against the Realtime Database; test media payloads are removed immediately.</p>
        <div id="healthRows" class="health-list"><small class="hint">Run the health check to see results.</small></div>
      </div>
      <div class="card">
        <h3>${icon("device")}Services</h3>
        <div class="health-list">
          <div class="health-row ok">${icon("check")}<div><b>Firebase Authentication</b><small>Admin: ${esc(ctx.user?.email || "not signed in")}</small></div></div>
          <div class="health-row ${online ? "ok" : "bad"}">${icon(online ? "check" : "x")}<div><b>Realtime Database</b><small>${esc(fb.db?.app?.options?.databaseURL || "emarni-chat-default-rtdb")}</small></div></div>
          <div class="health-row ok">${icon("check")}<div><b>Presence service</b><small>${Object.keys(directory).length} directory entries visible</small></div></div>
          <div class="health-row ok">${icon("check")}<div><b>Media service</b><small>Realtime Database records; Cloud Storage disabled</small></div></div>
          <div class="health-row ok">${icon("check")}<div><b>WebRTC calls</b><small>Peer-to-peer; database holds signalling only</small></div></div>
        </div>
      </div>
    </div>`;
}
