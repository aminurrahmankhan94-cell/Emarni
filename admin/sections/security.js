// Security settings: admin identity, authorization diagnostics, session actions and audit trail.
import * as fb from "../../firebase.js";
import { $, esc, toast, icon, table, ago } from "../ui.js";
import { WatcherSet } from "../data.js";

export const title = "Security settings";
export const sub = "Admin identity, authorization diagnostics and session controls.";

const watchers = new WatcherSet();
let audit = [];
let code = "checking";

export function unmount() { watchers.clear(); }

export async function mount(view, ctx, setActions) {
  setActions(`<button class="btn sm danger" id="secLogout">${icon("lock")}Secure sign out</button>`);
  $("#secLogout").addEventListener("click", async () => {
    await fb.logAdmin("logout", ctx.user?.uid || "", {}).catch(() => {});
    await fb.signOutAccount().catch(() => {});
    location.reload();
  });
  watchers.add(fb.watchAdminAudit(l => { audit = l; render(); }));
  code = await fb.checkAdmin(ctx.user).catch(() => "rules");
  render();
}

function render() {
  const view = $("#view");
  const u = fb.getCurrentUser() || {};
  const provider = u.providerData?.[0]?.providerId || "password";
  const sessions = audit.filter(l => ["login", "logout"].includes(l.action)).slice(0, 20);
  view.innerHTML = `
    <div class="two-col">
      <div class="card">
        <h3>${icon("shield")}Admin identity</h3>
        <div class="detail-grid">
          <div class="d"><small>Authorized email</small><b class="mono">${esc(fb.ADMIN_EMAIL)}</b></div>
          <div class="d"><small>Signed in as</small><b class="mono">${esc(u.email || "—")}</b></div>
          <div class="d"><small>UID</small><b class="mono">${esc(u.uid || "—")}</b></div>
          <div class="d"><small>Provider</small><b>${esc(provider)}</b></div>
          <div class="d"><small>Authorization result</small><b><span class="st ${code === "ok" ? "ok" : "bad"}">${esc(code)}</span></b></div>
          <div class="d"><small>Session</small><b>Firebase persisted session</b></div>
        </div>
        <div class="maintenance-row">
          <button class="btn sm ghost" id="secReset">${icon("lock")}Send password reset email</button>
          <button class="btn sm ghost" id="secRecheck">${icon("shield")}Re-check authorization</button>
        </div>
        <p class="hint">Passwords are never stored or displayed in this console. Failed sign-in attempts are visible in the Firebase Authentication console; this client cannot read that list.</p>
      </div>
      <div class="card">
        <h3>${icon("dot")}Recent admin sessions</h3>
        <div id="secTable"></div>
      </div>
    </div>
    <div class="card">
      <h3>${icon("lock")}Authorization model</h3>
      <ul class="note-list">
        <li>Access requires a signed-in Firebase account whose email exactly matches <b>${esc(fb.ADMIN_EMAIL)}</b>.</li>
        <li>Server-side Realtime Database rules enforce <code>admins/&lt;uid&gt; = true</code> or a verified custom claim; hiding the UI alone is never sufficient.</li>
        <li>Ordinary users cannot write to <code>adminSettings</code>, <code>adminAudit</code>, <code>moderation</code> or other admin paths.</li>
        <li>Destructive actions require a confirmation dialog and write an audit record with admin UID, target and result.</li>
      </ul>
    </div>`;

  $("#secReset").addEventListener("click", async () => {
    try { await fb.sendResetEmail(u.email); toast("Reset email sent"); } catch (e) { toast(e.message || "Failed"); }
  });
  $("#secRecheck").addEventListener("click", async () => {
    code = await fb.checkAdmin(fb.getCurrentUser()).catch(() => "rules");
    toast(`Authorization: ${code}`); render();
  });

  table($("#secTable"), {
    rows: sessions,
    empty: "Session history appears after sign-in events.",
    columns: [
      { label: "Event", render: l => `<span class="pill">${esc(l.action)}</span>` },
      { label: "Time", render: l => ago(l.at) },
      { label: "Admin", render: l => `<small class="mono">${esc(l.adminUid || "").slice(0, 10)}</small>` }
    ]
  });
}
