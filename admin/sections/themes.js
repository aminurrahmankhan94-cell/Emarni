// Theme management: four themes, availability flags, platform default and live preview.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, skeleton } from "../ui.js";
import { WatcherSet } from "../data.js";

export const title = "Theme management";
export const sub = "Four complete themes; availability and default managed server-side.";

const watchers = new WatcherSet();
let server = { enabled: {}, default: "blackred" };

const THEMES = [
  { id: "weather", name: "Weather Adaptive", desc: "Preserved EMARNI atmosphere: weather and time-based visuals.", swatch: ["#0f172a", "#38bdf8", "#f59e0b"] },
  { id: "whitered", name: "White & Red", desc: "Premium light interface, white surfaces, red primary actions.", swatch: ["#ffffff", "#ef4444", "#f1f5f9"] },
  { id: "blackred", name: "Black & Red", desc: "Premium dark interface, deep black cards and red accents.", swatch: ["#0b0b0f", "#ef4444", "#1c1c22"] },
  { id: "crimson", name: "Slate & Crimson", desc: "Graphite and slate surfaces with crimson highlights.", swatch: ["#1e293b", "#dc2626", "#64748b"] }
];

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 4);
  watchers.add(fb.watchAdminThemes(t => { server = { enabled: {}, default: "blackred", ...t }; render(); }));
}

function applyLocal(id) {
  document.documentElement.dataset.atheme = id;
  try { localStorage.setItem("em-admin-theme", id); } catch { /* ignore */ }
  const sel = $("#themeSelect"); if (sel) sel.value = id;
}

function render() {
  const view = $("#view");
  view.innerHTML = `
    <p class="hint">Each theme applies to the whole dashboard: cards, tables, dialogs, inputs and navigation. A user's own device preference is remembered locally; this page controls which themes are offered and the platform default.</p>
    <div class="theme-grid">
      ${THEMES.map(t => {
        const enabled = server.enabled[t.id] !== false;
        return `<div class="theme-card ${enabled ? "" : "disabled"}" data-theme="${t.id}">
          <div class="theme-preview" style="background:${t.swatch[0]}">
            <span style="background:${t.swatch[1]}"></span><span style="background:${t.swatch[2]}"></span>
          </div>
          <h3>${esc(t.name)}</h3>
          <p>${esc(t.desc)}</p>
          <div class="theme-actions">
            <button class="btn sm" data-preview="${t.id}">${icon("eye")}Preview</button>
            <label class="switch"><input type="checkbox" data-enable="${t.id}" ${enabled ? "checked" : ""}><span></span>Available</label>
            ${server.default === t.id ? `<span class="st ok">Default</span>` : `<button class="btn sm ghost" data-default="${t.id}">Set default</button>`}
          </div>
        </div>`;
      }).join("")}
    </div>`;

  view.querySelectorAll("[data-preview]").forEach(b => b.addEventListener("click", () => {
    applyLocal(b.dataset.preview);
    toast("Preview applied to this device");
  }));
  view.querySelectorAll("[data-enable]").forEach(c => c.addEventListener("change", async () => {
    await fb.saveAdminThemes({ enabled: { ...server.enabled, [c.dataset.enable]: c.checked } }).catch(e => toast(e.message));
    toast(c.checked ? "Theme available" : "Theme hidden");
  }));
  view.querySelectorAll("[data-default]").forEach(b => b.addEventListener("click", async () => {
    await fb.saveAdminThemes({ default: b.dataset.default }).catch(e => toast(e.message));
    toast("Platform default updated");
  }));
}
