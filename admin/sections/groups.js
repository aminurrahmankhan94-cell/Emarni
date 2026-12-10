// Group management: directory, members inspection, suspension and removal.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, openDialog, confirmDialog, ago, fmtDate } from "../ui.js";
import { WatcherSet, uidIndex } from "../data.js";

export const title = "Group management";
export const sub = "All community groups, members and moderation status.";

const watchers = new WatcherSet();
let groups = [], directory = {}, query = "", filter = "all";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`<button class="btn sm ghost" id="grpRefresh">${icon("undo")}Refresh</button>`);
  $("#grpRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchAllGroups(g => { groups = g; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
}

function visible() {
  return groups.filter(g => {
    if (filter === "suspended" && !g.suspended) return false;
    if (filter === "active" && g.suspended) return false;
    if (!query) return true;
    return `${g.name || ""} ${g.createdBy || g.ownerUid || ""} ${g.id}`.toLowerCase().includes(query);
  });
}

function render() {
  const view = $("#view");
  const by = uidIndex(directory);
  view.innerHTML = `
    <div class="card filter-bar">
      <div class="chip-row">
        <button class="chip ${filter === "all" ? "on" : ""}" data-f="all">All (${groups.length})</button>
        <button class="chip ${filter === "active" ? "on" : ""}" data-f="active">Active</button>
        <button class="chip ${filter === "suspended" ? "on" : ""}" data-f="suspended">Suspended</button>
      </div>
      <input id="grpSearch" type="search" placeholder="Search group name, owner or ID" value="${esc(query)}">
    </div>
    <div class="card" id="grpTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#grpSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#grpTable"), {
    rows: visible(),
    empty: "No groups match this filter.",
    columns: [
      { label: "Group", render: g => `<b>${esc(g.name || "Unnamed group")}</b><small class="mono">${esc(g.id.slice(0, 10))}</small>` },
      { label: "Owner", render: g => esc(by[g.createdBy || g.ownerUid]?.displayName || (g.createdBy || g.ownerUid || "—").slice(0, 8)) },
      { label: "Members", render: g => Object.keys(g.members || {}).length || g.memberCount || 0 },
      { label: "Created", render: g => fmtDate(g.createdAt) },
      { label: "Status", render: g => g.suspended ? `<span class="st bad">Suspended</span>` : g.hidden ? `<span class="st warn">Hidden</span>` : `<span class="st ok">Active</span>` }
    ],
    actions: [
      { act: "members", label: "Members", icon: "users" },
      { act: "suspend", label: "Suspend", icon: "flag", show: g => !g.suspended },
      { act: "restore", label: "Restore", icon: "check", show: g => !!g.suspended },
      { act: "delete", label: "Delete", icon: "trash", danger: true }
    ],
    onAction: async (act, g) => {
      if (act === "members") viewMembers(g);
      else if (act === "suspend") {
        if (await confirmDialog({ title: "Suspend group?", message: `Members will not be able to post in "${g.name || g.id}".`, okText: "Suspend" })) {
          await fb.adminSetGroupFlag(g.id, { suspended: true }).then(() => toast("Group suspended")).catch(e => toast(e.message));
        }
      } else if (act === "restore") {
        await fb.adminSetGroupFlag(g.id, { suspended: false, hidden: false }).then(() => toast("Group restored")).catch(e => toast(e.message));
      } else if (act === "delete") {
        if (await confirmDialog({ title: "Delete group?", message: `This removes "${g.name || g.id}", its messages and member index entries. This cannot be undone.`, okText: "Delete group" })) {
          await fb.adminDeleteGroup(g.id).then(() => toast("Group deleted")).catch(e => toast(e.message));
        }
      }
    }
  });
}

function viewMembers(g) {
  const by = uidIndex(directory);
  const members = Object.entries(g.members || {}).map(([uid, m]) => ({
    name: by[uid]?.displayName || by[uid]?.emarniId || uid.slice(0, 10),
    role: uid === (g.createdBy || g.ownerUid) ? "Owner" : (m?.role || "Member"),
    uid
  }));
  openDialog({
    title: `${g.name || "Group"} · ${members.length} members`,
    body: `<div class="feed-list">${members.map(m => `<div class="feed-item"><span class="av sm"><span>${esc(m.name[0].toUpperCase())}</span></span><div class="grow"><b>${esc(m.name)}</b><small class="mono">${esc(m.uid)}</small></div><span class="pill">${esc(m.role)}</span></div>`).join("") || "<small>No members recorded.</small>"}</div>`,
    actions: [{ label: "Close", ghost: true, onClick: close => close() }]
  });
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
