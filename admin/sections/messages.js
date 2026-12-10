// Messages management: read-only conversation directory with audit-logged inspection.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, openDialog, ago, fmtTime, skeleton } from "../ui.js";
import { WatcherSet, pathList, uidIndex } from "../data.js";

export const title = "Messages management";
export const sub = "Private and group conversations. Inspections are recorded in the audit log.";

const watchers = new WatcherSet();
let directory = {};
let rows = [];
let query = "";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`<button class="btn sm ghost" id="msgRefresh">${icon("undo")}Refresh</button>`);
  $("#msgRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
  await load();
}

async function load() {
  const [priv, grpMsgs, groups] = await Promise.all([
    pathList("privateRooms"), pathList("groupMessages"), pathList("groups")
  ]);
  const by = uidIndex(directory);
  const gmap = Object.fromEntries(groups.map(g => [g.id, g]));
  rows = [
    ...priv.map(r => {
      const members = Object.keys(r.members || {});
      const peerId = members.find(uid => uid !== "admin-self") || members[0];
      const peer = by[peerId] || {};
      return {
        scope: "private", id: r.id,
        title: peer.displayName || peer.emarniId || `Room ${r.id.slice(0, 6)}`,
        participants: members.length,
        messages: r.messages ? Object.keys(r.messages).length : 0,
        lastAt: Object.values(r.messages || {}).slice(-1)[0]?.createdAt || r.createdAt || 0
      };
    }),
    ...groups.map(g => ({
      scope: "group", id: g.id,
      title: g.name || `Group ${g.id.slice(0, 6)}`,
      owner: by[g.createdBy || g.ownerUid]?.displayName || g.createdBy || g.ownerUid || "—",
      participants: Object.keys(g.members || {}).length || g.memberCount || 0,
      messages: grpMsgs.find(m => m.id === g.id)?.messages ? Object.keys(grpMsgs.find(m => m.id === g.id).messages).length : 0,
      lastAt: g.createdAt || 0
    }))
  ].sort((a, b) => Number(b.lastAt) - Number(a.lastAt));
  render();
}

function render() {
  const view = $("#view");
  const visible = rows.filter(r => !query || `${r.title} ${r.id} ${r.owner || ""}`.toLowerCase().includes(query));
  view.innerHTML = `
    <div class="card filter-bar">
      <input id="msgSearch" type="search" placeholder="Search conversations by name or ID" value="${esc(query)}">
      <small class="hint">Inspection of a conversation creates an audit record. Messages are never edited from this console.</small>
    </div>
    <div class="card" id="msgTable"></div>`;
  const input = $("#msgSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#msgTable"), {
    rows: visible,
    empty: "No conversations yet.",
    columns: [
      { label: "Type", render: r => `<span class="pill ${r.scope}">${r.scope === "private" ? "Private" : "Group"}</span>` },
      { label: "Conversation", render: r => `<b>${esc(r.title)}</b><small class="mono">${esc(r.id.slice(0, 10))}…</small>` },
      { label: "Participants", render: r => r.participants },
      { label: "Messages", render: r => r.messages },
      { label: "Owner", render: r => esc(r.owner || "—") },
      { label: "Last activity", render: r => ago(r.lastAt) }
    ],
    actions: [{ act: "open", label: "Inspect", icon: "search" }],
    onAction: (act, r) => { if (act === "open") inspect(r); }
  });
}

function inspect(r) {
  fb.logAdminOpen(r.scope, r.id).catch(() => {});
  openDialog({
    title: `${r.scope === "private" ? "Private conversation" : "Group"} · ${r.title}`,
    body: `<p class="hint">Inspection recorded at ${fmtTime(Date.now())}. Only message metadata and text are shown; this console cannot alter messages.</p><div class="chat-preview" id="inspectLog"><div class="sk sk-row"></div></div>`,
    actions: [{ label: "Close", ghost: true, onClick: close => close() }]
  });
  let first = true;
  const off = fb.watchRoomMessagesFor(r.scope, r.id, items => {
    const box = $("#inspectLog");
    if (!box) { off(); return; }
    const by = uidIndex(directory);
    box.innerHTML = items.slice(-40).map(m => `
      <div class="chat-line">
        <small>${esc(by[m.uid]?.displayName || m.uid?.slice(0, 8) || "member")} · ${fmtTime(m.createdAt)}</small>
        <div>${esc(m.text || (m.fileId || m.mediaId ? "Attachment (metadata record)" : ""))}</div>
      </div>`).join("") || `<small class="hint">No messages visible.</small>`;
    if (first) { first = false; }
  });
  // stop listening when the dialog closes
  const dlg = $("#dlgAdmin");
  const stop = () => { off(); dlg.removeEventListener("close", stop); };
  dlg.addEventListener("close", stop);
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
