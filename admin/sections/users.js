// User management: directory, search, filters, moderation actions and per-user detail.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, confirmDialog, askText, openDialog, avatar, ago, fmtDate, bytes } from "../ui.js";
import { WatcherSet } from "../data.js";

export const title = "User management";
export const sub = "Directory, account status, presence and moderation actions.";

let dir = {}, presence = {}, moderation = {}, accounts = {};
const watchers = new WatcherSet();
let rows = [];
let filter = "all";
let query = "";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 8);
  setActions(`<button class="btn sm ghost" id="usersRefresh">${icon("undo")}Refresh</button>`);
  $("#usersRefresh").addEventListener("click", () => ctx.remount());

  watchers.add(fb.watchUserDirectory(d => { dir = d; render(); }));
  watchers.add(fb.watchPresence(p => { presence = p; render(); }));
  watchers.add(fb.watchModeration(m => { moderation = m; render(); }));
  watchers.add(fb.watchPath("userAccounts", a => { accounts = a || {}; render(); }));
}

function buildRows() {
  return Object.values(dir).map(p => ({
    ...p,
    email: accounts[p.uid]?.email || "",
    online: !!presence[p.uid]?.online,
    lastSeen: presence[p.uid]?.lastSeen,
    mod: moderation[p.uid]
  }));
}

function visible() {
  return buildRows().filter(u => {
    if (filter === "online" && !u.online) return false;
    if (filter === "suspended" && u.mod?.state !== "suspended") return false;
    if (filter === "recent" && Date.now() - Number(u.createdAt) > 7 * 86400000) return false;
    if (filter === "active" && u.mod?.state === "suspended") return false;
    if (!query) return true;
    const hay = `${u.displayName || ""} ${u.email || ""} ${u.emarniId || ""} ${u.uid || ""}`.toLowerCase();
    return hay.includes(query);
  });
}

function render() {
  const view = $("#view");
  if (!view) return;
  rows = visible();
  const chips = [
    ["all", `All (${Object.keys(dir).length})`],
    ["active", "Active"],
    ["online", "Online"],
    ["suspended", "Suspended"],
    ["recent", "New this week"]
  ];
  view.innerHTML = `
    <div class="card filter-bar">
      <div class="chip-row">${chips.map(([k, label]) => `<button class="chip ${filter === k ? "on" : ""}" data-f="${k}">${label}</button>`).join("")}</div>
      <input id="usersSearch" type="search" placeholder="Name, email, Emarni ID or UID" value="${esc(query)}">
    </div>
    <div class="card" id="usersTable"></div>`;

  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#usersSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); input.setSelectionRange(input.value.length, input.value.length); });

  table($("#usersTable"), {
    rows,
    empty: "No users match this filter yet.",
    columns: [
      { label: "User", render: u => `${avatar(u)}<div class="cell-main"><div><b>${esc(u.displayName || "Emarni user")}</b><small>${esc(u.emarniId || "")}${u.online ? " · online" : ""}</small></div></div>` },
      { label: "Email", render: u => `<span class="mono">${esc(u.email || "—")}</span>` },
      { label: "Status", render: u => u.mod?.state === "suspended" ? `<span class="st bad">Suspended</span>` : u.online ? `<span class="st ok">Online</span>` : `<span class="st">Active</span>` },
      { label: "Last active", render: u => ago(u.lastSeen) },
      { label: "Joined", render: u => fmtDate(u.createdAt) }
    ],
    actions: [{ act: "open", label: "Manage", icon: "pen" }],
    onAction: (act, u) => { if (act === "open") openUser(u); }
  });
}

async function openUser(u) {
  const [friends, groupsSnap, postsSnap] = await Promise.all([
    fb.adminGetFriendships(u.uid).catch(() => ({})),
    fb.adminGetUserGroups(u.uid).catch(() => ({})),
    fb.get(fb.query(fb.ref(fb.db, "posts"), fb.orderByChild("uid"), fb.equalTo(u.uid), fb.limitToLast(5))).then(s => {
      const out = []; s?.forEach(c => out.push({ id: c.key, ...c.val() })); return out;
    }).catch(() => [])
  ]);
  const friendCount = Object.keys(friends).length;
  const groupList = Object.entries(groupsSnap).map(([gid, g]) => g?.name || gid);
  const suspended = u.mod?.state === "suspended";

  openDialog({
    title: `Manage ${u.displayName || u.emarniId || "user"}`,
    body: `
      <div class="detail-grid">
        <div class="d"><small>Display name</small><b>${esc(u.displayName || "—")}</b></div>
        <div class="d"><small>Emarni ID</small><b class="mono">${esc(u.emarniId || "—")}</b></div>
        <div class="d"><small>Email</small><b class="mono">${esc(u.email || "—")}</b></div>
        <div class="d"><small>UID</small><b class="mono">${esc(u.uid)}</b></div>
        <div class="d"><small>Friends</small><b>${friendCount}</b></div>
        <div class="d"><small>Groups</small><b>${groupList.length}</b></div>
        <div class="d"><small>Joined</small><b>${fmtDate(u.createdAt)}</b></div>
        <div class="d"><small>Presence</small><b>${u.online ? "Online now" : "Offline · " + ago(u.lastSeen)}</b></div>
      </div>
      ${u.bio ? `<div class="text-area">${esc(u.bio)}</div>` : ""}
      ${groupList.length ? `<div><small class="hint">Groups: ${groupList.map(esc).join(", ")}</small></div>` : ""}
      <div>
        <h3 style="font-size:12px;color:var(--ad-muted)">Recent posts (${postsSnap.length})</h3>
        <div class="feed-list">
        ${postsSnap.length ? postsSnap.map(p => `<div class="feed-item">${icon("sparkle")}<div class="grow"><b>${esc((p.text || "Media post").slice(0, 90))}</b><small>${ago(p.createdAt)}</small></div></div>`).join("") : "<small>No posts yet.</small>"}
        </div>
      </div>`,
    actions: [
      { label: suspended ? "Restore account" : "Suspend account", danger: !suspended, onClick: close => suspend(u, suspended, close) },
      { label: "Send notification", onClick: close => notifyUser(u, close) },
      { label: "Reset password email", ghost: true, onClick: close => resetPw(u, close) },
      { label: "Delete account data", danger: true, onClick: close => removeUser(u, close) },
      { label: "Close", ghost: true, onClick: close => close() }
    ]
  });
}

async function suspend(u, suspended, close) {
  if (!suspended) {
    const reason = await askText({ title: `Suspend ${u.displayName || u.uid}`, placeholder: "Reason (visible in audit log)", okText: "Suspend" });
    if (reason == null) return;
    try { await fb.setModerationState(u.uid, "suspended", reason); toast("Account suspended"); close(); }
    catch (err) { toast(err.message || "Action failed"); }
  } else {
    try { await fb.setModerationState(u.uid, "active"); toast("Account restored"); close(); }
    catch (err) { toast(err.message || "Action failed"); }
  }
}

async function notifyUser(u, close) {
  const body = await askText({ title: `Notify ${u.displayName || "user"}`, placeholder: "Message to send", okText: "Send" });
  if (body == null) return;
  const title = await askText({ title: "Notification title", placeholder: "e.g. Important update", okText: "Send", required: true });
  if (title == null) return;
  try {
    await fb.sendAdminNotification({ title, body, kind: "targeted", target: "single", toUid: u.uid });
    toast("Notification sent"); close();
  } catch (err) { toast(err.message || "Send failed"); }
}

async function resetPw(u, close) {
  if (!u.email) return toast("This account has no email on file");
  try { await fb.sendResetEmail(u.email); toast(`Reset email sent to ${u.email}`); close(); }
  catch (err) { toast(err.message || "Reset failed"); }
}

async function removeUser(u, close) {
  const ok = await confirmDialog({
    title: "Delete this account's data?",
    message: `Database profile, directory entry and presence for ${u.displayName || u.uid} will be removed. The Firebase Authentication record must then be deleted from the Firebase Console; the account is banned until then. This cannot be undone.`,
    okText: "Delete data"
  });
  if (!ok) return;
  try { await fb.adminDeleteUserData(u.uid); toast("User data removed"); close(); render(); }
  catch (err) { toast(err.message || "Delete failed"); }
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
