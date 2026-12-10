// Advertisement management: requests, approval queue, pause/extend/remove, payment verification.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, openDialog, confirmDialog, askText, ago, money, fmtDate } from "../ui.js";
import { WatcherSet, uidIndex } from "../data.js";

export const title = "Advertisements";
export const sub = "Approval workflow and payment review. Payments are never auto-verified.";

const watchers = new WatcherSet();
let requests = [], ads = [], directory = {}, filter = "pending", query = "";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 8);
  setActions(`<button class="btn sm ghost" id="adRefresh">${icon("undo")}Refresh</button>`);
  $("#adRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchAllAdRequests(r => { requests = r; render(); }));
  watchers.add(fb.watchAllAds(a => { ads = a; render(); }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
}

function visible() {
  const by = uidIndex(directory);
  return requests.filter(r => {
    const ad = ads.find(a => a.id === r.aid);
    if (filter === "pending" && r.status !== "pending") return false;
    if (filter === "active" && r.status !== "active") return false;
    if (filter === "rejected" && !["rejected", "removed"].includes(r.status)) return false;
    if (filter === "paused" && !(ad && ad.paused)) return false;
    if (!query) return true;
    return `${r.title || ""} ${by[r.uid]?.displayName || ""} ${r.category || ""} ${r.txnId || ""}`.toLowerCase().includes(query);
  });
}

function render() {
  const view = $("#view");
  const countStatus = s => requests.filter(r => r.status === s).length;
  const by = uidIndex(directory);
  const requestedSum = requests.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const verifiedSum = requests.filter(r => r.paymentVerified).reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const pendingVerify = requests.filter(r => r.status === "active" && !r.paymentVerified).length;

  view.innerHTML = `
    <div class="stat-grid small">
      <div class="stat"><div class="stat-top"><span>Requested (entered by users)</span>${icon("megaphone")}</div><b>${money(requestedSum)}</b><small>not a verified revenue figure</small></div>
      <div class="stat"><div class="stat-top"><span>Human-verified payments</span>${icon("check")}</div><b>${money(verifiedSum)}</b><small>only marked after manual review</small></div>
      <div class="stat"><div class="stat-top"><span>Pending approval</span>${icon("dot")}</div><b>${countStatus("pending")}</b><small>${pendingVerify} active awaiting payment check</small></div>
      <div class="stat"><div class="stat-top"><span>Rejected</span>${icon("x")}</div><b>${countStatus("rejected")}</b><small>${requests.filter(r => r.status === "active").length} active in feed</small></div>
    </div>
    <div class="card filter-bar">
      <div class="chip-row">
        ${[["pending", `Pending (${countStatus("pending")})`], ["active", `Active (${countStatus("active")})`], ["paused", "Paused"], ["rejected", `Rejected (${countStatus("rejected")})`], ["all", "All"]]
          .map(([k, l]) => `<button class="chip ${filter === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}
      </div>
      <input id="adSearch" type="search" placeholder="Search title, owner, category or transaction ID" value="${esc(query)}">
    </div>
    <div class="card" id="adTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#adSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#adTable"), {
    rows: visible(),
    empty: "No advertisements in this filter.",
    columns: [
      { label: "Advertisement", render: r => `<b>${esc(r.title || "Untitled")}</b><small>${esc(r.category || "Other")}</small>` },
      { label: "Owner", render: r => esc(by[r.uid]?.displayName || r.uid?.slice(0, 8) || "—") },
      { label: "Amount", render: r => `${money(r.amount)}${r.paymentVerified ? ' <span class="st ok">verified</span>' : ' <span class="st warn">unverified</span>'}` },
      { label: "Payment", render: r => `<small class="mono">${esc(r.payMethod || "—")} · ${esc(r.txnId || "no txn id")}</small>` },
      { label: "Submitted", render: r => fmtDate(r.createdAt) },
      { label: "Status", render: r => {
          const ad = ads.find(a => a.id === r.aid);
          if (ad?.paused) return `<span class="st warn">Paused</span>`;
          if (r.status === "active") return `<span class="st ok">Active</span>`;
          if (r.status === "pending") return `<span class="st warn">Pending</span>`;
          if (r.status === "rejected") return `<span class="st bad">Rejected</span>`;
          return `<span class="st">${esc(r.status)}</span>`;
        } }
    ],
    actions: [
      { act: "view", label: "Review", icon: "search" },
      { act: "approve", label: "Approve", icon: "check", show: r => r.status === "pending" },
      { act: "reject", label: "Reject", icon: "x", danger: true, show: r => r.status === "pending" || r.status === "active" },
      { act: "verify", label: "Verify payment", icon: "shield", show: r => r.status === "active" && !r.paymentVerified },
      { act: "unverify", label: "Unverify", icon: "shield", show: r => r.paymentVerified },
      { act: "pause", label: "Pause", icon: "dot", show: r => r.status === "active" && !ads.find(a => a.id === r.aid)?.paused },
      { act: "resume", label: "Resume", icon: "check", show: r => ads.find(a => a.id === r.aid)?.paused },
      { act: "extend", label: "Extend", icon: "plus", show: r => r.status === "active" },
      { act: "remove", label: "Remove", icon: "trash", danger: true, show: r => r.status === "active" }
    ],
    onAction: async (act, r) => {
      const ad = ads.find(a => a.id === r.aid);
      if (act === "view") review(r, ad);
      else if (act === "approve") {
        if (await confirmDialog({ title: "Approve advertisement?", message: `"${r.title}" goes live for ${r.days || 0} days. Confirm the transaction was checked separately.`, okText: "Approve" })) {
          await fb.decideAd(r, true).then(() => toast("Advertisement approved")).catch(e => toast(e.message));
        }
      } else if (act === "reject") {
        const reason = await askText({ title: "Rejection reason", placeholder: "Shown to the requester", okText: "Reject" });
        if (reason != null) await fb.adminRejectAd(r, reason).then(() => toast("Rejected")).catch(e => toast(e.message));
      } else if (act === "verify") {
        if (await confirmDialog({ title: "Mark payment verified?", message: "Only after checking the actual transaction against your records.", okText: "Mark verified" })) {
          await fb.setAdPaymentVerified(r.aid, r.uid, true).then(() => toast("Payment marked verified")).catch(e => toast(e.message));
        }
      } else if (act === "unverify") {
        await fb.setAdPaymentVerified(r.aid, r.uid, false).then(() => toast("Verification removed")).catch(e => toast(e.message));
      } else if (act === "pause") await fb.setAdPaused(r.aid, true).then(() => toast("Paused")).catch(e => toast(e.message));
      else if (act === "resume") await fb.setAdPaused(r.aid, false).then(() => toast("Resumed")).catch(e => toast(e.message));
      else if (act === "extend") {
        const days = await askText({ title: "Extend in days", placeholder: "e.g. 7", okText: "Extend" });
        if (days != null) await fb.extendAd(r.aid, ad?.expiresAt || Date.now(), Number(days)).then(() => toast("Extended")).catch(e => toast(e.message));
      } else if (act === "remove") {
        if (await confirmDialog({ title: "Remove advertisement?", message: `Removes "${r.title}" from the feed.`, okText: "Remove" })) {
          await fb.removeAd(r.aid, r.uid).then(() => toast("Removed")).catch(e => toast(e.message));
        }
      }
    }
  });
}

function review(r, ad) {
  const by = uidIndex(directory);
  openDialog({
    title: `Ad review · ${r.title || "Untitled"}`,
    body: `
      <div class="detail-grid">
        <div class="d"><small>Owner</small><b>${esc(by[r.uid]?.displayName || r.uid || "—")}</b></div>
        <div class="d"><small>Category</small><b>${esc(r.category || "—")}</b></div>
        <div class="d"><small>Amount (user entered)</small><b>${money(r.amount)}</b></div>
        <div class="d"><small>Method / Txn</small><b class="mono">${esc(r.payMethod || "—")} / ${esc(r.txnId || "none")}</b></div>
        <div class="d"><small>Duration</small><b>${r.days || 0} days</b></div>
        <div class="d"><small>Submitted</small><b>${fmtDate(r.createdAt)}</b></div>
        <div class="d"><small>Live until</small><b>${ad ? fmtDate(ad.expiresAt) : "—"}</b></div>
        <div class="d"><small>Payment verified</small><b>${r.paymentVerified ? "Yes" : "No — manual check required"}</b></div>
      </div>
      <div class="text-area">${esc(r.body || r.link || "No description.")}</div>
      <p class="hint">User-entered amounts are requests, not verified revenue. Verify only after reviewing the actual payment record.</p>`,
    actions: [{ label: "Close", ghost: true, onClick: close => close() }]
  });
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
