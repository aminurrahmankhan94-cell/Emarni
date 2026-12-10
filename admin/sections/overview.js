// Dashboard overview: real-time statistics, charts, recent activity and quick actions.
import * as fb from "../../firebase.js";
import { $, $$, esc, toast, icon, statCard, table, skeleton, emptyState, ago } from "../ui.js";
import { seriesByDay, countInRange, pathCount, groupCount } from "../data.js";
import { lineChart, donut } from "../charts.js";

export const title = "Dashboard overview";
export const sub = "Live platform statistics, trends and recent activity.";

let dir = {}, presence = {}, posts = [], reports = [], adReqs = [], ads = [], adoptions = [], groups = [], calls = [];
let unsub = [];

export function unmount() { unsub.forEach(off => { try { off(); } catch {} }); unsub = []; }

export async function mount(view, ctx, setActions) {
  skeleton(view, 8);
  setActions(`<button class="btn sm ghost" type="button" id="ovRefresh">${icon("undo")}Refresh</button>`);
  $("#ovRefresh")?.addEventListener("click", () => ctx.remount());

  const watch = (fn, cb) => unsub.push(fn(cb, () => {}));
  watch(fb.watchUserDirectory, d => { dir = d; render(); });
  watch(fb.watchPresence, p => { presence = p; render(); });
  watch(fb.watchAllPosts, p => { posts = p; render(); });
  watch(fb.watchAllReports, r => { reports = r; render(); });
  watch(fb.watchAllAdRequests, a => { adReqs = a; render(); });
  watch(fb.watchAllAds, a => { ads = a; render(); });
  watch(fb.watchAllAdoptions, a => { adoptions = a; render(); });
  watch(fb.watchAllGroups, g => { groups = g; render(); });
  watch(fb.watchCallRooms, c => { calls = c; render(); });

  const [dmRooms, grpMsgs, likes, comments] = await Promise.all([
    pathCount("privateRooms"), pathCount("groupMessages"), pathCount("postLikes"), pathCount("postComments")
  ]);
  view.dataset.meta = JSON.stringify({ dmRooms, grpMsgs, likes, comments });
  render();
}

function usersArray() { return Object.values(dir); }

function render() {
  const view = $("#view");
  if (!view) return;
  const users = usersArray();
  const online = Object.values(presence).filter(p => p?.online).length;
  const pendingReports = reports.filter(r => r.status === "open" || r.status === "under_review");
  const resolved = reports.filter(r => r.status === "resolved").length;
  const pendingAds = adReqs.filter(a => a.status === "pending");
  const activeAds = ads.filter(a => !a.paused && Number(a.expiresAt) > Date.now());
  const activeCalls = calls.filter(c => Object.keys(c.participants || {}).length > 0);
  const meta = JSON.parse(view.dataset.meta || "{}");

  const stats = [
    statCard({ icon: "users", label: "Registered users", value: users.length, sub: `${online} online now` }),
    statCard({ icon: "users", label: "New today", value: countInRange(users, "createdAt", 1), sub: "last 24 hours" }),
    statCard({ icon: "users", label: "New this week", value: countInRange(users, "createdAt", 7), sub: "last 7 days" }),
    statCard({ icon: "users", label: "New this month", value: countInRange(users, "createdAt", 30), sub: "last 30 days" }),
    statCard({ icon: "chat", label: "Conversations", value: meta.dmRooms || 0, sub: `${meta.grpMsgs || 0} group message threads` }),
    statCard({ icon: "sparkle", label: "Total posts", value: posts.length, sub: `${meta.likes || 0} likes · ${meta.comments || 0} comment threads` }),
    statCard({ icon: "circle", label: "Groups", value: groups.length, sub: "active group chats" }),
    statCard({ icon: "megaphone", label: "Ads live", value: activeAds.length, sub: `${pendingAds.length} pending requests` }),
    statCard({ icon: "flag", label: "Open reports", value: pendingReports.length, sub: `${resolved} resolved` }),
    statCard({ icon: "paw", label: "Adoption listings", value: adoptions.length, sub: "free adoption only" }),
    statCard({ icon: "phone", label: "Active calls", value: activeCalls.length, sub: "signalling rooms" }),
    statCard({ icon: "image", label: "Media records", value: "DB", sub: "see Media section" })
  ];

  const reg = seriesByDay(users, "createdAt", 14);
  const postSeries = seriesByDay(posts, "createdAt", 14);
  const reportGroups = groupCount(reports, "status");
  const adGroups = groupCount(adReqs, "status");

  view.innerHTML = `
    <div class="stat-grid">${stats.join("")}</div>
    <div class="two-col">
      <div class="card">
        <h3>${icon("line")}Registration growth · 14 days</h3>
        <div class="chart-box" id="ovRegChart"></div>
      </div>
      <div class="card">
        <h3>${icon("flag")}Reports by status</h3>
        <div class="chart-box" id="ovReportChart" style="min-height:160px"></div>
        <div class="chart-legend">
          <span><i style="background:#fbbf24"></i>Open ${reportGroups.open || 0}</span>
          <span><i style="background:#34d399"></i>Resolved ${reportGroups.resolved || 0}</span>
          <span><i style="background:#fb7185"></i>Dismissed ${reportGroups.dismissed || 0}</span>
        </div>
      </div>
    </div>
    <div class="two-col">
      <div class="card">
        <h3>${icon("sparkle")}Posts · 14 days</h3>
        <div class="chart-box" id="ovPostChart"></div>
      </div>
      <div class="card">
        <h3>${icon("megaphone")}Ad requests by status</h3>
        <div class="chart-box" id="ovAdChart" style="min-height:160px"></div>
        <div class="chart-legend">
          <span><i style="background:#fbbf24"></i>Pending ${adGroups.pending || 0}</span>
          <span><i style="background:#34d399"></i>Approved/Active ${adGroups.active || 0}</span>
          <span><i style="background:#fb7185"></i>Rejected ${adGroups.rejected || 0}</span>
        </div>
      </div>
    </div>
    <div class="two-col">
      <div class="card">
        <h3>${icon("dot")}Recent activity</h3>
        <div class="feed-list" id="ovFeed"></div>
      </div>
      <div class="card">
        <h3>${icon("bolt")}Quick actions</h3>
        <div class="quick-actions">
          <button class="qa" data-go="users">${icon("users")}Manage users</button>
          <button class="qa" data-go="reports">${icon("flag")}Review reports</button>
          <button class="qa" data-go="ads">${icon("megaphone")}Approve ads</button>
          <button class="qa" data-go="notifications">${icon("bell")}Send announcement</button>
          <button class="qa" data-go="posts">${icon("sparkle")}Moderate posts</button>
          <button class="qa" data-go="audit">${icon("shield")}Audit log</button>
        </div>
      </div>
    </div>`;

  lineChart($("#ovRegChart"), { labels: reg.labels, series: [{ name: "Users", color: "#ef4444", values: reg.values }] });
  lineChart($("#ovPostChart"), { labels: postSeries.labels, series: [{ name: "Posts", color: "#f87171", values: postSeries.values }] });
  donut($("#ovReportChart"), [
    { label: "Open", value: reportGroups.open || 0, color: "#fbbf24" },
    { label: "Resolved", value: reportGroups.resolved || 0, color: "#34d399" },
    { label: "Dismissed", value: reportGroups.dismissed || 0, color: "#fb7185" }
  ]);
  donut($("#ovAdChart"), [
    { label: "Pending", value: adGroups.pending || 0, color: "#fbbf24" },
    { label: "Active", value: adGroups.active || 0, color: "#34d399" },
    { label: "Rejected", value: adGroups.rejected || 0, color: "#fb7185" }
  ]);

  const feed = [
    ...posts.slice(0, 5).map(p => ({ ic: "sparkle", title: `New post by ${p.uid}`, sub: (p.text || "Media post").slice(0, 80), at: p.createdAt })),
    ...reports.slice(0, 5).map(r => ({ ic: "flag", title: `Report · ${r.type}`, sub: r.reason || r.messageText || "", at: r.createdAt })),
    ...adReqs.slice(0, 5).map(a => ({ ic: "megaphone", title: `Ad request: ${a.title}`, sub: `${a.category || ""} · BDT ${a.amount || 0}`, at: a.createdAt })),
    ...users.slice(-5).reverse().map(u => ({ ic: "user", title: `New user: ${u.displayName || u.emarniId}`, sub: `Emarni ID ${u.emarniId || "—"}`, at: u.createdAt }))
  ].sort((a, b) => Number(b.at) - Number(a.at)).slice(0, 8);

  $("#ovFeed").innerHTML = feed.length
    ? feed.map(f => `<div class="feed-item">${icon(f.ic)}<div class="grow"><b>${esc(f.title)}</b><small>${esc(f.sub)}</small></div><small>${ago(f.at)}</small></div>`).join("")
    : `<div class="empty-state">${icon("dot")}<b>No recent activity yet</b></div>`;

  view.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => ctx.go(b.dataset.go)));
}
