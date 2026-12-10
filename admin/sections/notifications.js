// Notification center: announcements, maintenance/security notices, targeted and broadcast sends.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, confirmDialog, ago } from "../ui.js";
import { WatcherSet } from "../data.js";

export const title = "Notifications";
export const sub = "System announcements and targeted user messages with send history.";

const watchers = new WatcherSet();
let history = [], directory = {}, pickUid = "";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 4);
  watchers.add(fb.watchAllNotifications(n => { history = n; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
}

function render() {
  const view = $("#view");
  view.innerHTML = `
    <div class="two-col">
      <div class="card">
        <h3>${icon("send")}Compose notification</h3>
        <label class="field"><span>Kind</span>
          <select id="nKind">
            <option value="announcement">Announcement</option>
            <option value="maintenance">Maintenance notice</option>
            <option value="security">Security notice</option>
            <option value="targeted">Targeted user message</option>
          </select>
        </label>
        <label class="field"><span>Audience</span>
          <select id="nTarget">
            <option value="all">All users (broadcast)</option>
            <option value="single">Single user</option>
          </select>
        </label>
        <label class="field" id="userPickWrap" hidden><span>User (search directory)</span>
          <input id="nUser" type="search" placeholder="Type a name or Emarni ID">
          <div id="nUserList" class="pick-list"></div>
        </label>
        <label class="field"><span>Title</span><input id="nTitle" maxlength="120" placeholder="Notification title"></label>
        <label class="field"><span>Message</span><textarea id="nBody" rows="4" maxlength="500" placeholder="Message body"></textarea></label>
        <button class="btn" id="nSend">${icon("send")}Send notification</button>
        <small class="hint">Broadcasting sends to every directory entry; a confirmation appears before sending.</small>
      </div>
      <div class="card">
        <h3>${icon("bell")}Send history</h3>
        <div id="nTable"></div>
      </div>
    </div>`;

  const targetSel = $("#nTarget");
  const kindSel = $("#nKind");
  targetSel.addEventListener("change", () => {
    $("#userPickWrap").hidden = targetSel.value !== "single";
    if (targetSel.value === "single") kindSel.value = "targeted";
  });
  kindSel.addEventListener("change", () => { if (kindSel.value === "targeted") targetSel.value = "single"; });

  const list = $("#nUserList");
  $("#nUser").addEventListener("input", e => {
    const q = e.target.value.trim().toLowerCase();
    list.innerHTML = Object.values(directory)
      .filter(p => `${p.displayName || ""} ${p.emarniId || ""}`.toLowerCase().includes(q)).slice(0, 8)
      .map(p => `<button type="button" class="pick-item" data-uid="${esc(p.uid)}">${esc(p.displayName || p.emarniId)} <small class="mono">${esc(p.emarniId || "")}</small></button>`).join("");
    list.querySelectorAll("[data-uid]").forEach(b => b.addEventListener("click", () => {
      pickUid = b.dataset.uid;
      $("#nUser").value = b.textContent.trim();
      list.innerHTML = "";
    }));
  });

  $("#nSend").addEventListener("click", async () => {
    const title = $("#nTitle").value.trim();
    const body = $("#nBody").value.trim();
    const target = targetSel.value;
    if (!title || !body) return toast("Title and message are required");
    if (target === "single" && !pickUid) return toast("Pick a recipient user first");
    if (target === "all" && !(await confirmDialog({ title: "Broadcast to all users?", message: `This sends "${title}" to every registered account.`, okText: "Send to all" }))) return;
    const btn = $("#nSend");
    btn.disabled = true;
    try {
      const res = await fb.sendAdminNotification({
        title, body,
        kind: kindSel.value,
        target,
        toUid: target === "single" ? pickUid : null
      });
      toast(`Sent to ${res.recipients} recipient(s)`);
      $("#nTitle").value = ""; $("#nBody").value = ""; pickUid = ""; $("#nUser").value = "";
    } catch (err) { toast(err.message || "Send failed"); }
    finally { btn.disabled = false; }
  });

  table($("#nTable"), {
    rows: history.slice(0, 100),
    empty: "No notifications sent yet.",
    columns: [
      { label: "Notification", render: n => `<b>${esc(n.title)}</b><small>${esc(n.body || "").slice(0, 70)}</small>` },
      { label: "Kind", render: n => `<span class="pill">${esc(n.kind || "announcement")}</span>` },
      { label: "Audience", render: n => n.target === "single" ? `Single user` : `Broadcast · ${n.recipients || 0} delivered` },
      { label: "Sent", render: n => ago(n.createdAt) }
    ]
  });
}
