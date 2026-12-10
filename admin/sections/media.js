// Media management: database media records, size/type monitoring, cleanup and legacy reference scan.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, openDialog, confirmDialog, ago, bytes } from "../ui.js";
import { WatcherSet, pathList, uidIndex } from "../data.js";

export const title = "Media management";
export const sub = "Images and short audio notes stored as compressed Realtime Database records.";

const watchers = new WatcherSet();
let media = [], directory = {}, query = "", filter = "all";
let legacy = 0;

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`<button class="btn sm ghost" id="mediaRefresh">${icon("undo")}Refresh</button>`);
  $("#mediaRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchMediaLibrary(m => { media = m; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
  const [posts, adoptions, ads] = await Promise.all([pathList("posts"), pathList("adoptions"), pathList("ads")]);
  legacy = [...posts, ...adoptions, ...ads].filter(r => /^https?:/.test(r.photoURL || r.imageURL || r.mediaURL || "")).length;
  render();
}

function visible() {
  const by = uidIndex(directory);
  return media.filter(m => {
    if (filter !== "all" && m.kind !== filter) return false;
    if (!query) return true;
    const name = by[m.ownerUid]?.displayName || "";
    return `${m.name || ""} ${name} ${m.ownerUid} ${m.mime || ""}`.toLowerCase().includes(query);
  });
}

function render() {
  const view = $("#view");
  const by = uidIndex(directory);
  const totalBytes = media.reduce((s, m) => s + Number(m.size || 0), 0);
  const images = media.filter(m => m.kind === "image").length;
  const audios = media.filter(m => m.kind === "audio").length;
  view.innerHTML = `
    <div class="stat-grid small">
      <div class="stat"><div class="stat-top"><span>Records</span>${icon("image")}</div><b>${media.length}</b><small>${bytes(totalBytes)} in database</small></div>
      <div class="stat"><div class="stat-top"><span>Images</span>${icon("image")}</div><b>${images}</b><small>compressed &lt;= ${bytes(fb.MEDIA_LIMITS.imageCapBytes)}</small></div>
      <div class="stat"><div class="stat-top"><span>Audio / voice</span>${icon("mic")}</div><b>${audios}</b><small>capped at ${bytes(fb.MEDIA_LIMITS.audioMaxBytes)}</small></div>
      <div class="stat"><div class="stat-top"><span>Legacy URL refs</span>${icon("dot")}</div><b>${legacy}</b><small>read-only legacy records; never deleted here</small></div>
    </div>
    <div class="card filter-bar">
      <div class="chip-row">
        <button class="chip ${filter === "all" ? "on" : ""}" data-f="all">All</button>
        <button class="chip ${filter === "image" ? "on" : ""}" data-f="image">Images</button>
        <button class="chip ${filter === "audio" ? "on" : ""}" data-f="audio">Audio</button>
      </div>
      <input id="mediaSearch" type="search" placeholder="Search owner, filename or type" value="${esc(query)}">
    </div>
    <div class="card" id="mediaTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#mediaSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#mediaTable"), {
    rows: visible(),
    empty: "No media records found.",
    columns: [
      { label: "File", render: m => `<b>${esc(m.name || "record")}</b><small>${esc(m.mime || m.kind)}</small>` },
      { label: "Owner", render: m => esc(by[m.ownerUid]?.displayName || m.ownerUid?.slice(0, 10) || "—") },
      { label: "Size", render: m => bytes(m.size) },
      { label: "Type", render: m => `<span class="pill ${m.kind}">${m.kind}</span>` },
      { label: "Created", render: m => ago(m.createdAt) }
    ],
    actions: [
      { act: "view", label: "Preview", icon: "image" },
      { act: "delete", label: "Remove", icon: "trash", danger: true }
    ],
    onAction: async (act, m) => {
      if (act === "view") preview(m);
      else if (act === "delete") {
        if (await confirmDialog({ title: "Remove media record?", message: `Database record "${m.name || m.path}" will be removed. Posts referencing a missing record show a placeholder.`, okText: "Remove record" })) {
          await fb.deleteFile(m.path);
          await fb.logAdmin("media_delete", m.path, { kind: m.kind }).catch(() => {});
          toast("Media record removed");
        }
      }
    }
  });
}

async function preview(m) {
  const rec = await fb.getMediaRecord(m.path).catch(() => null);
  const body = rec?.data
    ? m.kind === "image"
      ? `<img src="${rec.data}" style="max-width:100%;border-radius:12px" alt="">`
      : `<audio controls src="${rec.data}" style="width:100%"></audio>`
    : `<small class="hint">Record exists but payload could not be read (broken or empty record).</small>`;
  openDialog({
    title: m.name || "Media record",
    body: `<div class="detail-grid">
      <div class="d"><small>Owner UID</small><b class="mono">${esc(m.ownerUid)}</b></div>
      <div class="d"><small>Size</small><b>${bytes(m.size)}</b></div>
      <div class="d"><small>Path</small><b class="mono">${esc(m.path)}</b></div>
      <div class="d"><small>Created</small><b>${ago(m.createdAt)}</b></div>
    </div>${body}`,
    actions: [{ label: "Close", ghost: true, onClick: close => close() }]
  });
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
