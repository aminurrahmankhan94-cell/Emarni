// Database management: path inventory, integrity diagnostics and guarded maintenance.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, skeleton, confirmDialog } from "../ui.js";
import { WatcherSet, pathList } from "../data.js";

export const title = "Database management";
export const sub = "Realtime Database inventory, integrity checks and protected maintenance.";

const watchers = new WatcherSet();
const PATHS = [
  ["users/<uid>/profile", "Profiles"], ["userAccounts", "Auth accounts mirror"], ["userDirectory", "Public directory"],
  ["friendships", "Friendships"], ["privateRooms", "Private rooms"], ["groupMessages", "Group messages"],
  ["groups", "Groups"], ["posts", "Posts"], ["postComments", "Comments"], ["postLikes", "Likes"],
  ["adRequests/<uid>", "Ad requests"], ["ads", "Live ads"], ["adoptions", "Pet listings"],
  ["adoptionRequests", "Adoption requests"], ["reports", "Reports"], ["moderationArchive", "Archive"],
  ["mediaLibrary/<uid>", "DB media records"], ["callHistory", "Call metadata"], ["callRooms", "Call signalling"],
  ["notifications", "Admin notifications"], ["adminAudit", "Audit logs"], ["adminSettings", "Settings"],
  ["presence", "Presence"]
];

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`<button class="btn sm ghost" id="dbScan">${icon("shield")}Run integrity scan</button>`);
  $("#dbScan").addEventListener("click", scan);
  view.innerHTML = `
    <div class="banner-note">${icon("lock")}This console never exposes a free-form database editor. Maintenance actions run guarded, one-by-one operations with confirmation. Firebase billing and Cloud Storage usage are not readable from the client and are therefore not reported.</div>
    <div class="card"><h3>${icon("device")}Path inventory</h3><div id="dbPaths" class="health-list"><div class="sk sk-row"></div></div></div>
    <div class="card"><h3>${icon("shield")}Integrity findings</h3><div id="dbFindings" class="health-list"><small class="hint">Run the integrity scan.</small></div></div>
    <div class="card"><h3>${icon("gear")}Protected maintenance</h3><div class="maintenance-row">
      <button class="btn danger" id="dbPruneCalls">${icon("trash")}Prune stale call rooms</button>
      <button class="btn danger" id="dbClearHealth">${icon("dot")}Remove my health marker</button>
      <button class="btn danger" id="dbOldArchive">${icon("archive")}Purge archive older than 30 days</button>
    </div></div>`;

  $("#dbPruneCalls").addEventListener("click", async () => {
    if (!(await confirmDialog({ title: "Prune stale call rooms?", message: "Empty signalling records older than 24 hours are removed." }))) return;
    const n = await fb.pruneStaleCallRooms().catch(e => { toast(e.message); return 0; });
    toast(`Pruned ${n} record(s)`);
  });
  $("#dbClearHealth").addEventListener("click", async () => {
    if (!(await confirmDialog({ title: "Remove health marker?", message: `Removes _health/${ctx.user.uid} (this admin only).` }))) return;
    await fb.remove(fb.ref(fb.db, `_health/${ctx.user.uid}`)).catch(e => toast(e.message));
    toast("Health marker removed");
  });
  $("#dbOldArchive").addEventListener("click", async () => {
    if (!(await confirmDialog({ title: "Purge old archive entries?", message: "moderationArchive entries older than 30 days are removed. Reports in the active queue are untouched." }))) return;
    const snap = await fb.get(fb.ref(fb.db, "moderationArchive"));
    const up = {}, cutoff = Date.now() - 30 * 86400000; let n = 0;
    snap?.forEach(c => { if (Number(c.val()?.archivedAt || c.val()?.createdAt || 0) < cutoff) { up[`moderationArchive/${c.key}`] = null; n += 1; } });
    if (n) await fb.update(fb.ref(fb.db), up);
    await fb.logAdmin("db_purge_archive", "", { removed: n }).catch(() => {});
    toast(`Purged ${n} old archive record(s)`);
  });

  renderInventory();
}

async function renderInventory() {
  const counts = await Promise.all(PATHS.map(async ([path]) => {
    const key = path.split("/")[0];
    const list = await pathList(key).catch(() => []);
    return [path, list.length];
  }));
  $("#dbPaths").innerHTML = counts.map(([path, n]) => `
    <div class="health-row ${n === 0 ? "" : "ok"}"><div><b class="mono">${esc(path)}</b><small>${n} record${n === 1 ? "" : "s"}</small></div><span class="st">${n === 0 ? "empty" : "indexed"}</span></div>`).join("");
}

async function scan() {
  $("#dbFindings").innerHTML = `<div class="sk sk-row"></div>`;
  const [users, posts, adoptions, reports, archive] = await Promise.all([
    pathList("userAccounts"), pathList("posts"), pathList("adoptions"), pathList("reports"), pathList("moderationArchive")
  ]);
  const dir = await pathList("userDirectory");
  const findings = [];
  const missingName = users.filter(u => !u.displayName).length;
  if (missingName) findings.push({ level: "warn", text: `${missingName} account(s) without a display name.` });
  const ids = dir.map(u => u.emarniId).filter(Boolean);
  const dups = ids.filter((v, i) => ids.indexOf(v) !== i);
  if (dups.length) findings.push({ level: "bad", text: `${new Set(dups).size} duplicate Emarni ID(s): ${[...new Set(dups)].slice(0, 5).join(", ")}` });
  const known = new Set(dir.map(u => u.uid));
  const orphanPosts = posts.filter(p => p.uid && !known.has(p.uid)).length;
  if (orphanPosts) findings.push({ level: "warn", text: `${orphanPosts} post(s) reference an author no longer in the directory.` });
  const orphanPets = adoptions.filter(p => p.uid && !known.has(p.uid)).length;
  if (orphanPets) findings.push({ level: "warn", text: `${orphanPets} adoption listing(s) reference an owner no longer in the directory.` });
  const noReason = reports.filter(r => !r.reason && !r.messageText).length;
  if (noReason) findings.push({ level: "warn", text: `${noReason} report(s) missing a reason/description.` });
  if (!findings.length) findings.push({ level: "ok", text: "No structural issues detected in the sampled paths." });
  $("#dbFindings").innerHTML = findings.map(f => `
    <div class="health-row ${f.level === "ok" ? "ok" : f.level === "bad" ? "bad" : ""}">${icon(f.level === "ok" ? "check" : "flag")}<div><b>${esc(f.text)}</b></div></div>`).join("");
}
