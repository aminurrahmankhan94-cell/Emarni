// Settings center: grouped platform preferences persisted under adminSettings/<section>.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, skeleton } from "../ui.js";
import { WatcherSet } from "../data.js";

export const title = "Settings center";
export const sub = "General, appearance policy, users, communication, content, ads and privacy settings.";

const watchers = new WatcherSet();
let settings = {};

const SECTIONS = [
  {
    key: "general", label: "General", icon: "gear",
    fields: [
      { k: "appName", label: "Application name", type: "text" },
      { k: "announcement", label: "Platform announcement banner", type: "textarea" },
      { k: "maintenanceMode", label: "Maintenance mode (blocks new public activity)", type: "toggle" },
      { k: "defaultLanguage", label: "Default language", type: "select", options: [["en", "English"], ["bn", "বাংলা"], ["ar", "العربية"]] },
      { k: "timeFormat", label: "Time format", type: "select", options: [["12h", "12-hour"], ["24h", "24-hour"]] },
      { k: "dateFormat", label: "Date format", type: "select", options: [["locale", "Localized"], ["iso", "ISO 2026-01-01"]] }
    ]
  },
  {
    key: "users", label: "User policies", icon: "users",
    fields: [
      { k: "allowRegistration", label: "Allow new account registration", type: "toggle", def: true },
      { k: "requireVerification", label: "Require email verification before posting", type: "toggle" }
    ]
  },
  {
    key: "communication", label: "Communication", icon: "chat",
    fields: [
      { k: "allowDm", label: "Allow private messages", type: "toggle", def: true },
      { k: "allowGroups", label: "Allow group creation", type: "toggle", def: true },
      { k: "allowCalls", label: "Allow audio/video calls", type: "toggle", def: true }
    ]
  },
  {
    key: "content", label: "Content & media", icon: "sparkle",
    fields: [
      { k: "allowPosts", label: "Allow public posts", type: "toggle", def: true },
      { k: "allowComments", label: "Allow comments", type: "toggle", def: true },
      { k: "mediaNote", label: "Media policy note shown to users", type: "textarea", def: "Photos and short voice notes only; videos and large files are not supported." }
    ]
  },
  {
    key: "ads", label: "Advertisements", icon: "megaphone",
    fields: [
      { k: "allowAds", label: "Allow advertisement requests", type: "toggle", def: true },
      { k: "minAmount", label: "Minimum request amount (BDT)", type: "number", def: 50 },
      { k: "maxDays", label: "Maximum campaign duration (days)", type: "number", def: 30 },
      { k: "requireApproval", label: "Require admin approval before publishing", type: "toggle", def: true }
    ]
  },
  {
    key: "privacy", label: "Privacy & retention", icon: "shield",
    fields: [
      { k: "privacyNotice", label: "Privacy notice", type: "textarea", def: "Messages and posts are visible to participants and administrators for safety moderation. Private conversations are inspected only when a report exists." },
      { k: "retentionNote", label: "Data retention policy", type: "textarea", def: "Deleted messages are kept in a moderation archive for 30 days, then removed. Account deletion removes profile, directory and content records." }
    ]
  }
];

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  skeleton(view, 4);
  watchers.add(fb.watchAdminSettings(s => { settings = s || {}; render(); }));
}

function render() {
  const view = $("#view");
  view.innerHTML = `<div class="settings-grid">${SECTIONS.map(sec => {
    const cur = settings[sec.key] || {};
    return `<div class="card settings-card" data-sec="${sec.key}">
      <h3>${icon(sec.icon)}${esc(sec.label)}</h3>
      ${sec.fields.map(f => {
        const val = cur[f.k] ?? f.def ?? (f.type === "toggle" ? false : "");
        if (f.type === "toggle") return `<label class="switch row"><input type="checkbox" data-k="${f.k}" ${val ? "checked" : ""}><span></span>${esc(f.label)}</label>`;
        if (f.type === "select") return `<label class="field"><span>${esc(f.label)}</span><select data-k="${f.k}">${f.options.map(([v, l]) => `<option value="${v}" ${val === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
        if (f.type === "textarea") return `<label class="field"><span>${esc(f.label)}</span><textarea rows="3" data-k="${f.k}">${esc(val)}</textarea></label>`;
        return `<label class="field"><span>${esc(f.label)}</span><input type="${f.type}" data-k="${f.k}" value="${esc(val)}"></label>`;
      }).join("")}
      <button class="btn sm" data-save="${sec.key}">${icon("check")}Save ${sec.label}</button>
    </div>`;
  }).join("")}</div>`;

  view.querySelectorAll("[data-save]").forEach(btn => btn.addEventListener("click", async () => {
    const card = btn.closest(".settings-card");
    const secKey = btn.dataset.save;
    const patch = {};
    card.querySelectorAll("[data-k]").forEach(input => {
      if (input.type === "checkbox") patch[input.dataset.k] = input.checked;
      else if (input.type === "number") patch[input.dataset.k] = Number(input.value) || 0;
      else patch[input.dataset.k] = input.value;
    });
    btn.disabled = true;
    try { await fb.saveAdminSettings(secKey, patch); toast("Settings saved"); }
    catch (e) { toast(e.message || "Save failed"); }
    finally { btn.disabled = false; }
  }));
}
