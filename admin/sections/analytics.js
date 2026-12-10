// Analytics: growth, activity, moderation and advertisement trends; CSV/JSON export.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, skeleton } from "../ui.js";
import { WatcherSet, seriesByDay, countInRange, downloadCSV, downloadJSON } from "../data.js";
import { lineChart, barChart } from "../charts.js";

export const title = "Analytics & exports";
export const sub = "User, content, communication, advertisement and moderation trends.";

const watchers = new WatcherSet();
let users = [], posts = [], reports = [], adReqs = [], range = 30;

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`
    <button class="btn sm ghost" id="expCSV">${icon("send")}Export CSV</button>
    <button class="btn sm ghost" id="expJSON">${icon("send")}Export JSON</button>`);
  watchers.add(fb.watchUserDirectory(d => { users = Object.values(d); render(); }));
  watchers.add(fb.watchAllPosts(p => { posts = p; render(); }));
  watchers.add(fb.watchAllReports(r => { reports = r; render(); }));
  watchers.add(fb.watchAllAdRequests(a => { adReqs = a; render(); }));
  $("#expCSV").addEventListener("click", exportCSV);
  $("#expJSON").addEventListener("click", exportJSON);
}

function render() {
  const view = $("#view");
  const chips = [7, 30, 90].map(n => `<button class="chip ${range === n ? "on" : ""}" data-r="${n}">Last ${n} days</button>`).join("");
  view.innerHTML = `
    <div class="card filter-bar"><div class="chip-row">${chips}</div></div>
    <div class="stat-grid small">
      <div class="stat"><b>${countInRange(users, "createdAt", range)}</b><small>New users</small></div>
      <div class="stat"><b>${countInRange(posts, "createdAt", range)}</b><small>Posts created</small></div>
      <div class="stat"><b>${countInRange(reports, "createdAt", range)}</b><small>Reports submitted</small></div>
      <div class="stat"><b>${countInRange(adReqs, "createdAt", range)}</b><small>Ad requests</small></div>
    </div>
    <div class="two-col">
      <div class="card"><h3>${icon("users")}Registrations · ${range}d</h3><div class="chart-box" id="anReg"></div></div>
      <div class="card"><h3>${icon("sparkle")}Posts · ${range}d</h3><div class="chart-box" id="anPost"></div></div>
    </div>
    <div class="two-col">
      <div class="card"><h3>${icon("flag")}Reports · ${range}d</h3><div class="chart-box" id="anRep"></div></div>
      <div class="card"><h3>${icon("megaphone")}Ad requests · ${range}d</h3><div class="chart-box" id="anAd"></div></div>
    </div>
    <div class="card"><h3>${icon("users")}Most active authors (current feed)</h3><div id="anAuthors" class="feed-list"></div></div>`;

  view.querySelectorAll("[data-r]").forEach(b => b.addEventListener("click", () => { range = Number(b.dataset.r); render(); }));

  const reg = seriesByDay(users, "createdAt", range);
  const post = seriesByDay(posts, "createdAt", range);
  const rep = seriesByDay(reports, "createdAt", range);
  const ad = seriesByDay(adReqs, "createdAt", range);
  lineChart($("#anReg"), { labels: reg.labels, series: [{ name: "Users", color: "#ef4444", values: reg.values }] });
  lineChart($("#anPost"), { labels: post.labels, series: [{ name: "Posts", color: "#f87171", values: post.values }] });
  barChart($("#anRep"), { labels: rep.labels, values: rep.values });
  barChart($("#anAd"), { labels: ad.labels, values: ad.values, color: "#fbbf24" });

  const byAuthor = {};
  posts.forEach(p => { byAuthor[p.uid] = (byAuthor[p.uid] || 0) + 1; });
  const top = Object.entries(byAuthor).sort((a, b) => b[1] - a[1]).slice(0, 8);
  $("#anAuthors").innerHTML = top.length ? top.map(([uid, n]) => `
    <div class="feed-item"><span class="av sm"><span>${esc(uid[0]?.toUpperCase() || "?")}</span></span>
      <div class="grow"><b class="mono">${esc(uid.slice(0, 14))}</b><small>${n} posts</small></div></div>`).join("")
    : "<small class='hint'>No posts yet.</small>";
}

function exportCSV() {
  downloadCSV(`emarni-analytics-${range}d.csv`,
    reports.map(r => ({ type: r.type, reason: r.reason, status: r.status, createdAt: r.createdAt })),
    [
      { key: "type", label: "Type" }, { key: "reason", label: "Reason" },
      { key: "status", label: "Status" }, { key: "createdAt", label: "Timestamp" }
    ]);
  toast("Reports CSV exported (no credentials included)");
}

function exportJSON() {
  downloadJSON(`emarni-analytics-${range}d.json`, {
    generatedAt: new Date().toISOString(),
    rangeDays: range,
    totals: {
      users: users.length, posts: posts.length, reports: reports.length, adRequests: adReqs.length,
      newUsers: countInRange(users, "createdAt", range),
      newPosts: countInRange(posts, "createdAt", range),
      newReports: countInRange(reports, "createdAt", range)
    },
    reports: reports.map(r => ({ type: r.type, reason: r.reason, status: r.status, createdAt: r.createdAt })),
    adRequests: adReqs.map(a => ({ title: a.title, category: a.category, status: a.status, createdAt: a.createdAt, amount: a.amount }))
  });
  toast("Analytics JSON exported (no credentials included)");
}
