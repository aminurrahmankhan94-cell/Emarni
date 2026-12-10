// Pet adoption management: listings, requests and free-adoption policy enforcement.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, skeleton, openDialog, confirmDialog, ago } from "../ui.js";
import { WatcherSet, uidIndex } from "../data.js";

export const title = "Pet adoption";
export const sub = "Free adoption listings only. No payments or pet sales.";

const watchers = new WatcherSet();
let pets = [], requests = {}, directory = {}, filter = "all", query = "";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 6);
  setActions(`<button class="btn sm ghost" id="petRefresh">${icon("undo")}Refresh</button>`);
  $("#petRefresh").addEventListener("click", () => ctx.remount());
  watchers.add(fb.watchAllAdoptions(p => { pets = p; render(); }));
  watchers.add(fb.watchAllAdoptionRequests(r => {
    const grouped = {};
    r.forEach(req => { (grouped[req.petId] ||= []).push(req); });
    requests = grouped; render();
  }));
  watchers.add(fb.watchUserDirectory(d => { directory = d; render(); }));
}

function visible() {
  return pets.filter(p => {
    if (filter !== "all" && p.status !== filter && !(filter === "hidden" && p.hidden)) return false;
    if (!query) return true;
    return `${p.name || ""} ${p.species || ""} ${p.breed || ""} ${p.location || ""}`.toLowerCase().includes(query);
  });
}

function render() {
  const view = $("#view");
  const by = uidIndex(directory);
  const counts = s => pets.filter(p => s(p)).length;
  view.innerHTML = `
    <div class="banner-note">${icon("paw")} EMARNI's adoption program is free-only. There are no paid listings, sales or transaction features in this section.</div>
    <div class="stat-grid small">
      <div class="stat"><b>${counts(p => p.status === "available")}</b><small>Available</small></div>
      <div class="stat"><b>${counts(p => p.status === "adopted")}</b><small>Adopted / completed</small></div>
      <div class="stat"><b>${counts(p => p.hidden)}</b><small>Hidden</small></div>
      <div class="stat"><b>${Object.keys(requests).length}</b><small>Listings with requests</small></div>
    </div>
    <div class="card filter-bar">
      <div class="chip-row">
        ${[["all", `All (${pets.length})`], ["available", "Available"], ["adopted", "Adopted"], ["rejected", "Rejected"], ["hidden", "Hidden"]]
          .map(([k, l]) => `<button class="chip ${filter === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}
      </div>
      <input id="petSearch" type="search" placeholder="Search name, species, breed or location" value="${esc(query)}">
    </div>
    <div class="card" id="petTable"></div>`;
  view.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.f; render(); }));
  const input = $("#petSearch");
  input.addEventListener("input", () => { query = input.value.trim().toLowerCase(); render(); input.focus(); });

  table($("#petTable"), {
    rows: visible(),
    empty: "No adoption listings match.",
    columns: [
      { label: "Pet", render: p => `<b>${esc(p.name || "Unnamed")}</b><small>${esc(p.species || "pet")}${p.breed ? ` · ${esc(p.breed)}` : ""}</small>` },
      { label: "Owner", render: p => esc(by[p.uid]?.displayName || p.uid?.slice(0, 8) || "—") },
      { label: "Location", render: p => esc(p.location || "—") },
      { label: "Requests", render: p => (requests[p.id] || []).length },
      { label: "Listed", render: p => ago(p.createdAt) },
      { label: "Status", render: p => p.hidden ? `<span class="st bad">Hidden</span>` : `<span class="st ${p.status === "adopted" ? "ok" : p.status === "rejected" ? "bad" : "warn"}">${esc(p.status || "available")}</span>` }
    ],
    actions: [
      { act: "requests", label: "Requests", icon: "users" },
      { act: "approve", label: "Approve", icon: "check", show: p => p.status !== "available" },
      { act: "adopt", label: "Mark adopted", icon: "paw", show: p => p.status === "available" },
      { act: "reject", label: "Reject", icon: "x", danger: true, show: p => p.status !== "rejected" },
      { act: "hide", label: "Hide", icon: "eye", show: p => !p.hidden },
      { act: "delete", label: "Remove", icon: "trash", danger: true }
    ],
    onAction: async (act, p) => {
      if (act === "requests") viewRequests(p);
      else if (act === "approve") await fb.adminSetAdoptionFlag(p.id, { status: "available", hidden: false }).then(() => toast("Listing approved")).catch(e => toast(e.message));
      else if (act === "adopt") await fb.adminSetAdoptionFlag(p.id, { status: "adopted" }).then(() => toast("Adoption marked complete")).catch(e => toast(e.message));
      else if (act === "reject") await fb.adminSetAdoptionFlag(p.id, { status: "rejected" }).then(() => toast("Listing rejected")).catch(e => toast(e.message));
      else if (act === "hide") await fb.adminSetAdoptionFlag(p.id, { hidden: true }).then(() => toast("Listing hidden")).catch(e => toast(e.message));
      else if (act === "delete") {
        if (await confirmDialog({ title: "Remove listing?", message: `"${p.name}" and its adoption requests will be removed.`, okText: "Remove" })) {
          await fb.adminDeleteAdoption(p.id).then(() => toast("Listing removed")).catch(e => toast(e.message));
        }
      }
    }
  });
}

function viewRequests(p) {
  const list = requests[p.id] || [];
  openDialog({
    title: `Adoption requests for ${p.name || "pet"}`,
    body: `<div class="feed-list">${list.map(r => `
      <div class="feed-item">
        <span class="av sm"><span>${esc((r.name || "?")[0].toUpperCase())}</span></span>
        <div class="grow"><b>${esc(r.name)}</b><small>${esc(r.message || "No message.")}</small><small>Requested ${ago(r.createdAt)}</small></div>
        <button class="btn sm danger" data-req="${r.uid}">Remove</button>
      </div>`).join("") || "<small>No requests yet.</small>"}</div>`,
    actions: [{ label: "Close", ghost: true, onClick: close => close() }]
  });
  $("#dlgBody").querySelectorAll("[data-req]").forEach(b => b.addEventListener("click", async () => {
    await fb.removeAdoptionRequest(p.id, b.dataset.req).catch(e => toast(e.message));
    toast("Request removed");
    b.closest(".feed-item")?.remove();
  }));
}

export function onQuery(q) { query = (q || "").toLowerCase(); render(); }
