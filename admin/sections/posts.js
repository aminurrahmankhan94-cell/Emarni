// Posts & content management: feed moderation, hidden/restore, deletion and stats.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, openDialog, confirmDialog, ago } from "../ui.js";
import { WatcherSet, uidIndex } from "../data.js";

export const title = "Posts & content management";
export const sub = "Text, image and audio posts; moderation and reported-content review.";

const watchers = new WatcherSet();
let posts = [], directory = {}, reports = [], query = "", filter = "all";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 8);
  setActions(`<button class="btn sm ghost" id="postRefresh">${icon("undo")}Refresh</button>`);
  $("#postRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchAllPosts(p => { posts = p; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
  watchers.add(fb.watchAllReports(r => { reports = r; render(); }));
}

function reportedIds() { return new Set(reports.filter(r => r.type === "post" && r.targetId).map(r => r.targetId)); }

function visible() {
  const rep = reportedIds();
  return posts.filter(p => {
    if (filter === "hidden" && !p.hidden) return false;
    if (filter === "reported" && !rep.has(p.id)) return false;
    if (filter === "text" && p.mediaType) return false;
    if (filter === "media" && !p.mediaType) return false;
    if (!query) return true;
    return `${p.text || ""} ${p.uid} ${by[p.uid]?.displayName || ""}`.toLowerCase().includes(query);
  });
}

function render() {
  const view = $("#view");
  const rep = reportedIds();
  const by = uidIndex(directory);
  const filters = [
    ["all", `All posts (${posts.length})`], ["text", "Text only"], ["media", "Media only"],
    ["reported", `Reported (${rep.size})`], ["hidden", `Hidden`]
  ];
  view.innerHTML = `
    <div class="card filter-bar">
      <div class="chip-row">${filters.map(([k, l]) => `<button class="chip ${filter === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}</div>
      <input id="postSearch" type="search" placeholder="Search text or author" value="${esc(query)}">
    </div>
    <div class="card" id="postTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#postSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#postTable"), {
    rows: visible(),
    empty: "No posts match this filter.",
    columns: [
      { label: "Author", render: p => `<b>${esc(by[p.uid]?.displayName || p.uid?.slice(0, 8) || "—")}</b><small class="mono">${esc(p.uid || "").slice(0, 10)}</small>` },
      { label: "Content", render: p => `<div class="cell-main"><b>${esc((p.text || "Media post").slice(0, 70))}</b><small>${p.mediaType ? `media: ${esc(p.mediaType)}` : "text"}</small></div>` },
      { label: "Flags", render: p => `${p.hidden ? '<span class="st bad">Hidden</span>' : ""}${rep.has(p.id) ? '<span class="st warn">Reported</span>' : ""}` },
      { label: "Posted", render: p => ago(p.createdAt) }
    ],
    actions: [
      { act: "view", label: "View", icon: "search" },
      { act: "hide", label: "Hide", icon: "eye", show: p => !p.hidden },
      { act: "restore", label: "Restore", icon: "check", show: p => !!p.hidden },
      { act: "delete", label: "Delete", icon: "trash", danger: true }
    ],
    onAction: async (act, p) => {
      if (act === "view") viewPost(p);
      else if (act === "hide") {
        if (await confirmDialog({ title: "Hide post?", message: "Author remains; the post will be marked hidden in the feed.", okText: "Hide post" })) {
          await fb.adminSetPostHidden(p.id, true).then(() => toast("Post hidden")).catch(e => toast(e.message));
        }
      } else if (act === "restore") {
        await fb.adminSetPostHidden(p.id, false).then(() => toast("Post restored")).catch(e => toast(e.message));
      } else if (act === "delete") {
        if (await confirmDialog({ title: "Delete post?", message: "The post content and its likes/comments index will be removed. This cannot be undone.", okText: "Delete post" })) {
          await fb.adminDeletePost(p.id).then(() => toast("Post deleted")).catch(e => toast(e.message));
        }
      }
    }
  });
}

async function viewPost(p) {
  const by = uidIndex(directory);
  const [likesSnap, commentsSnap] = await Promise.all([
    fb.get(fb.ref(fb.db, `postLikes/${p.id}`)).catch(() => null),
    fb.get(fb.ref(fb.db, `postComments/${p.id}`)).catch(() => null)
  ]);
  let mediaHTML = "";
  if (p.mediaId) {
    const path = p.mediaId.startsWith("mediaLibrary/") ? p.mediaId : `mediaLibrary/${p.uid}/${p.mediaId}`;
    const rec = await fb.getMediaRecord(path).catch(() => null);
    if (rec?.data) {
      mediaHTML = p.mediaType === "audio" || p.mediaType === "voice"
        ? `<audio controls src="${rec.data}" style="max-width:100%"></audio>`
        : `<img src="${rec.data}" alt="post media" style="max-width:100%;border-radius:12px">`;
    }
  } else if (p.mediaURL && /^https?:/.test(p.mediaURL)) {
    mediaHTML = `<small class="hint">Legacy hosted attachment reference: ${esc(p.mediaURL.slice(0, 80))}</small>`;
  }
  openDialog({
    title: "Post detail",
    body: `
      <div class="detail-grid">
        <div class="d"><small>Author</small><b>${esc(by[p.uid]?.displayName || p.uid || "—")}</b></div>
        <div class="d"><small>Likes</small><b>${likesSnap?.size || 0}</b></div>
        <div class="d"><small>Comments</small><b>${commentsSnap?.size || 0}</b></div>
        <div class="d"><small>Posted</small><b>${ago(p.createdAt)}</b></div>
      </div>
      <div class="text-area">${esc(p.text || "(no text)")}</div>
      ${mediaHTML}
      ${reports.filter(r => r.targetId === p.id).map(r => `<div class="report-note"><b>Report: ${esc(r.reason || r.type)}</b><small>${esc(r.messageText || "")} · ${ago(r.createdAt)}</small></div>`).join("")}`,
    actions: [{ label: "Close", ghost: true, onClick: close => close() }]
  });
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
