// EMARNI Master Admin — bootstrap, secure gate, router and shell behaviour.
import * as fb from "../firebase.js";
import { $, $$, esc, toast, icon, busy } from "./ui.js";
import { hydrate } from "../icons.js";
import { WatcherSet } from "./data.js";

const NAV = [
  { group: "Overview", items: [["overview", "Dashboard overview", "grid"]] },
  {
    group: "Manage",
    items: [
      ["users", "User management", "users"],
      ["messages", "Messages", "chat"],
      ["groups", "Groups", "circle"],
      ["posts", "Posts & content", "sparkle"],
      ["media", "Media", "image"],
      ["calls", "Calls", "phone"]
    ]
  },
  {
    group: "Moderation",
    items: [
      ["reports", "Reports & moderation", "flag"],
      ["ads", "Advertisements", "megaphone"],
      ["adoption", "Pet adoption", "paw"]
    ]
  },
  {
    group: "Engagement",
    items: [
      ["notifications", "Notifications", "bell"],
      ["analytics", "Analytics & exports", "line"]
    ]
  },
  {
    group: "System",
    items: [
      ["monitoring", "System monitoring", "device"],
      ["database", "Database management", "database"],
      ["audit", "Admin activity & audit logs", "shield"],
      ["themes", "Theme management", "sun"],
      ["settings", "General settings", "gear"],
      ["security", "Security settings", "lock"],
      ["about", "About EMARNI", "info"]
    ]
  }
];

const state = { user: null, section: "overview", mod: null, watchers: new WatcherSet(), searchTimer: 0 };

const store = {
  get(k, fallback) { try { return localStorage.getItem(`em-admin-${k}`) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(`em-admin-${k}`, v); } catch { /* private mode */ } }
};

const TITLES = Object.fromEntries(NAV.flatMap(g => g.items.map(([k, label]) => [k, label])));

// ---------- theme ----------
function applyTheme(theme) {
  document.documentElement.dataset.atheme = theme || "blackred";
  $("#themeSelect").value = theme || "blackred";
  store.set("theme", theme || "blackred");
}

// ---------- shell ----------
function renderNav() {
  $("#sideNav").innerHTML = NAV.map(g => `
    <div class="nav-group">
      <small>${esc(g.group)}</small>
      ${g.items.map(([key, label, ic]) => `
        <button class="nav-item" data-nav="${key}">${icon(ic)}<span>${esc(label)}</span></button>`).join("")}
    </div>`).join("");
  $$("#sideNav [data-nav]").forEach(btn =>
    btn.addEventListener("click", () => {
      route(btn.dataset.nav);
      closeMobileNav();
    })
  );
}

async function route(key) {
  if (!TITLES[key]) key = "overview";
  state.section = key;
  store.set("section", key);
  state.watchers.clear();
  if (state.mod?.unmount) { try { state.mod.unmount(); } catch { /* ignore */ } }
  state.mod = null;
  $$("#sideNav .nav-item").forEach(b => b.classList.toggle("on", b.dataset.nav === key));
  $("#crumbName").textContent = TITLES[key];
  $("#pageTitle").textContent = TITLES[key];
  $("#pageActions").innerHTML = "";
  $("#view").innerHTML = `<div class="sk" style="height:18px;width:36%;margin-bottom:12px"></div><div class="sk sk-row"></div><div class="sk sk-row"></div><div class="sk sk-row"></div>`;
  try {
    const mod = await import(`./sections/${key}.js`);
    state.mod = mod;
    $("#pageSub").textContent = mod.sub || "";
    await mod.mount($("#view"), ctx, actions => { $("#pageActions").innerHTML = actions || ""; });
  } catch (err) {
    console.error(err);
    $("#view").innerHTML = `<div class="empty-state">${icon("info")}<b>Section failed to load</b><small>${esc(err.message)}</small></div>`;
  }
}

function remount() {
  route(state.section);
  toast("Dashboard data reloaded");
}

const ctx = {
  get fb() { return fb; },
  get user() { return state.user; },
  go: route,
  remount,
  watchers: state.watchers
};

function setActions(html) { $("#pageActions").innerHTML = html || ""; }
const actions = setActions;

// ---------- auth gate ----------
async function boot(user) {
  state.user = user;
  $("#loginView").hidden = true;
  $("#shell").hidden = false;
  $("#adminName").textContent = user.displayName || "Administrator";
  $("#adminEmail").textContent = user.email || user.uid;
  const initial = (user.email || "A")[0].toUpperCase();
  $("#adminAv").innerHTML = `<span>${esc(initial)}</span>`;
  try { fb.establishPresence(); } catch { /* best effort */ }
  renderNav();
  await route(store.get("section", "overview"));
  fb.logAdmin("login", user.uid, { email: user.email || "" }).catch(() => {});
}

function showDeny(code, user) {
  $("#shell").hidden = true;
  $("#loginView").hidden = false;
  $("#loginForm").hidden = true;
  $("#denyCard").hidden = false;
  const uid = user?.uid || "unknown";
  const list = {
    no: [
      `Account <b>${esc(user?.email || uid)}</b> is not an administrator.`,
      `The authorized admin email is <b>infochat@emarni.com</b>.`,
      "In the Firebase Realtime Database, the authorized account must have <code>admins/&lt;uid&gt; = true</code>.",
      `This account UID: <span class="mono">${esc(uid)}</span>`
    ],
    email: [
      "The allowlist entry exists, but this account's email does not match the authorized admin email.",
      `Expected: <b>infochat@emarni.com</b>. This account: <b>${esc(user?.email || "no email")}</b>`
    ],
    rules: [
      "Security rules have not been published yet, so admin paths cannot be checked.",
      "Deploy <code>database.rules.json</code> in the Firebase Console, then set <code>admins/&lt;uid&gt; = true</code>.",
      `This account UID: <span class="mono">${esc(uid)}</span>`
    ]
  }[code] || ["Access denied."];
  $("#denyText").textContent = code === "rules" ? "Rules are not reachable." : "You are signed in, but this dashboard remains locked.";
  $("#denyList").innerHTML = list.map(l => `<li>${l}</li>`).join("");
}

async function submitLogin(event) {
  event.preventDefault();
  const btn = $("#loginBtn");
  busy(btn, true, "Signing in…");
  $("#loginError").textContent = "";
  try {
    const user = await fb.signInEmail($("#loginEmail").value.trim(), $("#loginPass").value);
    const code = await fb.checkAdmin(user);
    if (code === "ok") await boot(user);
    else showDeny(code, user);
  } catch (err) {
    $("#loginError").textContent =
      err?.code === "auth/invalid-credential" ? "Wrong admin email or password." :
      err?.code === "auth/too-many-requests" ? "Too many attempts. Wait a minute and try again." :
      err?.message || "Sign-in failed.";
  } finally {
    busy(btn, false);
  }
}

// ---------- wiring ----------
function closeMobileNav() {
  $("#side").classList.remove("open");
  $("#scrim").classList.remove("show");
}

function wire() {
  $("#loginForm").addEventListener("submit", submitLogin);
  $("#loginReset").addEventListener("click", async () => {
    const email = $("#loginEmail").value.trim();
    if (!email.includes("@")) return toast("Type the admin email first");
    try { await fb.sendResetEmail(email); toast("Reset email sent"); } catch (err) { toast(err.message || "Reset failed"); }
  });
  $("#denyBack").addEventListener("click", async () => { await fb.signOutAccount().catch(() => {}); location.reload(); });

  $("#themeSelect").addEventListener("change", e => applyTheme(e.target.value));
  $("#fsBtn").addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  $("#menuBtn").addEventListener("click", () => {
    $("#side").classList.toggle("open");
    $("#scrim").classList.toggle("show");
  });
  $("#scrim").addEventListener("click", closeMobileNav);
  $("#sideToggle").addEventListener("click", () => {
    if (window.matchMedia("(max-width: 980px)").matches) return closeMobileNav();
    document.documentElement.classList.toggle("rail-collapsed");
    store.set("rail", document.documentElement.classList.contains("rail-collapsed") ? "1" : "0");
  });

  $("#profileBtn").addEventListener("click", e => {
    e.stopPropagation();
    $("#profileMenu").hidden = !$("#profileMenu").hidden;
  });
  document.addEventListener("click", e => {
    if (!e.target.closest(".profile-wrap")) $("#profileMenu").hidden = true;
  });
  $("#profileMenu").addEventListener("click", async e => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    $("#profileMenu").hidden = true;
    if (act === "logout") {
      await fb.logAdmin("logout", state.user?.uid || "", {}).catch(() => {});
      await fb.signOutAccount().catch(() => {});
      location.reload();
    } else if (act === "refresh") {
      remount();
    } else if (act === "reset-pw") {
      try { await fb.sendResetEmail(state.user.email); toast("Password reset email sent"); } catch (err) { toast(err.message || "Reset failed"); }
    }
  });

  $("#globalSearch").addEventListener("input", e => {
    clearTimeout(state.searchTimer);
    const q = e.target.value.trim().toLowerCase();
    state.searchTimer = setTimeout(() => state.mod?.onQuery?.(q), 180);
  });
  $("#notifyBell").addEventListener("click", () => route("notifications"));

  if (store.get("rail") === "1") document.documentElement.classList.add("rail-collapsed");
  applyTheme(store.get("theme", "blackred"));
}

// ---------- boot ----------
wire();
hydrate();
// Progressive fallback: if the Firebase session callback is slow or blocked,
// the login gate must still be visible instead of leaving a black screen.
setTimeout(() => {
  if (!state.user && $("#shell").hidden) {
    $("#loginView").hidden = false;
    $("#loginForm").hidden = false;
    $("#denyCard").hidden = true;
  }
}, 1200);
fb.watchAuth(async user => {
  if (!user) {
    state.user = null;
    $("#shell").hidden = true;
    $("#loginView").hidden = false;
    $("#loginForm").hidden = false;
    $("#denyCard").hidden = true;
    return;
  }
  // Fast path: persistent Firebase session restores instantly; only the admin check awaits.
  try {
    const code = await fb.checkAdmin(user);
    if (code === "ok") await boot(user);
    else showDeny(code, user);
  } catch (err) {
    showDeny("rules", user);
  }
});
