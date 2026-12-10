// Shared helpers for the EMARNI admin dashboard.
import { icon as baseIcon } from "../icons.js";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
export const esc = value =>
  String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
export const icon = (name, cls = "") => baseIcon(name, cls);

let toastTimer = 0;
export function toast(message, ms = 2800) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

export function busy(btn, on, label = "Working…") {
  if (!btn) return;
  if (on) {
    btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `${label}<span class="nav-badge" style="margin-left:8px">…</span>`;
  } else {
    if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    btn.disabled = false;
  }
}

// ---------- formatting ----------
export const ago = ts => {
  const s = (Date.now() - (Number(ts) || 0)) / 1000;
  if (!Number(ts)) return "—";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(Number(ts)).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
};
export const fmtDate = ts => (Number(ts) ? new Date(Number(ts)).toLocaleDateString() : "—");
export const fmtTime = ts => (Number(ts) ? new Date(Number(ts)).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—");
export const bytes = n => {
  n = Number(n) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
};
export const money = n => `BDT ${Number(n || 0).toLocaleString()}`;

export function avatar(profile = {}, size = "sm") {
  const initial = esc((profile.displayName || profile.email || "A").trim()[0]?.toUpperCase() || "A");
  if (profile.photoURL) {
    return `<span class="av ${size}" style="--ring:${profile.accent || "#ef4444"}"><img alt="" src="${esc(profile.photoURL)}"></span>`;
  }
  return `<span class="av ${size}" style="--ring:${profile.accent || "#ef4444"}"><span>${initial}</span></span>`;
}

// ---------- generic table ----------
// columns: [{ key, label, render?(row) }]; actions: [{ act, label, icon, danger, show?(row) }]
export function table(el, { columns, rows, actions = [], onAction, empty = "No records yet." }) {
  if (!rows.length) {
    el.innerHTML = `<div class="empty-state">${icon("grid")}<b>${empty}</b></div>`;
    return;
  }
  const head = columns.map(c => `<th>${c.label}</th>`).join("") + (actions.length ? "<th></th>" : "");
  const body = rows.map((row, i) => {
    const cells = columns.map(c => `<td>${c.render ? c.render(row, i) : esc(row[c.key])}</td>`).join("");
    const btns = actions
      .filter(a => !a.show || a.show(row))
      .map(a => `<button class="btn sm ${a.danger ? "danger" : "ghost"}" type="button" data-act="${a.act}" data-row="${i}">${a.icon ? icon(a.icon) : ""}${a.label}</button>`)
      .join("");
    return `<tr>${cells}${actions.length ? `<td><div class="actions">${btns}</div></td>` : ""}</tr>`;
  }).join("");
  el.innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  if (onAction) {
    el.onclick = event => {
      const btn = event.target.closest("[data-act]");
      if (!btn) return;
      onAction(btn.dataset.act, rows[Number(btn.dataset.row)], btn);
    };
  }
}

// ---------- dialog ----------
export function openDialog({ title = "Details", body = "", actions = [] }) {
  const dlg = $("#dlgAdmin");
  $("#dlgTitle").textContent = title;
  $("#dlgBody").innerHTML = body;
  const foot = $("#dlgFoot");
  foot.innerHTML = "";
  actions.forEach(a => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `btn sm ${a.danger ? "danger" : a.ghost ? "ghost" : ""}`;
    b.textContent = a.label;
    b.addEventListener("click", async () => {
      if (a.onClick) await a.onClick(() => dlg.close());
      else dlg.close();
    });
    foot.appendChild(b);
  });
  if (!dlg.open) dlg.showModal();
  return dlg;
}

export function closeDialog() {
  $("#dlgAdmin")?.close();
}

export function confirmDialog({ title = "Please confirm", message = "", okText = "Confirm", danger = true }) {
  return new Promise(resolve => {
    openDialog({
      title,
      body: `<p>${esc(message)}</p>`,
      actions: [
        { label: "Cancel", ghost: true, onClick: close => { close(); resolve(false); } },
        { label: okText, danger, onClick: close => { close(); resolve(true); } }
      ]
    });
  });
}

export function askText({ title = "Input", placeholder = "", okText = "Save", required = true, value = "" }) {
  return new Promise(resolve => {
    openDialog({
      title,
      body: `<label style="display:grid;gap:6px;color:var(--ad-muted);font-size:13px">Value
        <textarea id="askArea" rows="3" placeholder="${esc(placeholder)}">${esc(value)}</textarea></label>`,
      actions: [
        { label: "Cancel", ghost: true, onClick: close => { close(); resolve(null); } },
        {
          label: okText,
          onClick: close => {
            const v = $("#askArea").value.trim();
            if (required && !v) return;
            close();
            resolve(v);
          }
        }
      ]
    });
  });
}

// ---------- skeleton / empty ----------
export function skeleton(el, rows = 6) {
  el.innerHTML = `<div class="sk" style="height:18px;width:40%;margin-bottom:14px"></div>` +
    Array.from({ length: rows }, () => `<div class="sk sk-row"></div>`).join("");
}
export function emptyState(el, ic = "grid", title = "Nothing here yet.", sub = "") {
  el.innerHTML = `<div class="empty-state">${icon(ic)}<b>${title}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
}

export function statCard({ icon: ic, label, value, sub = "", delta = "" }) {
  return `<div class="stat">
    <div class="stat-top"><span>${esc(label)}</span>${icon(ic)}</div>
    <b>${value}</b>
    <small>${delta ? `<span class="delta ${delta.dir}">${esc(delta.text)}</span> · ` : ""}${esc(sub)}</small>
  </div>`;
}
