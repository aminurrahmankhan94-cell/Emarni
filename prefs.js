// Preferences saved on this device, and the screen layout (phone or desktop) that fits the window.
// v10 themes: weather (time/weather atmosphere), whitered, blackred, crimson.
// Only non-sensitive UI preferences live here; no credentials or tokens are stored.
const KEY = "emarni-prefs-v3";
const LEGACY_KEY = "emarni-prefs-v2";
export const THEMES = ["weather", "whitered", "blackred", "crimson"];
export const THEME_LABELS = {
  weather: "Weather adaptive",
  whitered: "White & Red",
  blackred: "Black & Red",
  crimson: "Slate & Crimson"
};

const DEFAULTS = {
  layout: "auto", // "auto" | "phone" | "desktop"
  theme: "weather",
  fog: true,
  reduceMotion: false,
  compact: false,
  largeText: false,
  sound: true,
  cards: true,
  osNotify: true,
  preview: true,
  envTheme: true,
  soundMaster: true,
  soundUi: true,
  soundCalls: true
};

let prefs = { ...DEFAULTS };
let lastDevice = "";
const subs = new Set();
const phoneQuery = window.matchMedia ? window.matchMedia("(max-width: 760px), (pointer: coarse) and (max-width: 1024px)") : null;
const colorSchemeQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

function migrateLegacy() {
  try {
    if (localStorage.getItem(KEY) || !localStorage.getItem(LEGACY_KEY)) return;
    const old = JSON.parse(localStorage.getItem(LEGACY_KEY) || "{}");
    const map = { dark: "blackred", light: "whitered", auto: "weather" };
    if (old.theme && map[old.theme]) old.theme = map[old.theme];
    localStorage.setItem(KEY, JSON.stringify(old));
  } catch { /* keep defaults */ }
}

function load() {
  migrateLegacy();
  try {
    prefs = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    prefs = { ...DEFAULTS };
  }
  if (!THEMES.includes(prefs.theme)) prefs.theme = DEFAULTS.theme;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage is blocked (private mode): the choice still lasts for this visit.
  }
}

export function getPref(key) {
  return prefs[key];
}

export function setPref(key, value) {
  prefs[key] = value;
  save();
  apply();
  subs.forEach(fn => fn(prefs));
}

export function resetPrefs() {
  prefs = { ...DEFAULTS };
  save();
  apply();
  subs.forEach(fn => fn(prefs));
}

export function onPrefs(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

// "phone" or "desktop", from the chosen layout or, when set to auto, from the window size.
export function currentDevice() {
  if (prefs.layout === "phone" || prefs.layout === "desktop") return prefs.layout;
  return phoneQuery?.matches ? "phone" : "desktop";
}

// Internal CSS theme key; the stored value stays one of the four v10 themes.
function cssTheme() {
  if (prefs.theme === "whitered") return "light";
  if (prefs.theme === "crimson") return "crimson";
  return "dark";
}

function apply() {
  const root = document.documentElement;
  const device = currentDevice();
  root.dataset.device = device;
  root.dataset.theme = cssTheme();
  root.dataset.themeKey = prefs.theme;
  root.style.colorScheme = cssTheme() === "light" ? "light" : "dark";
  root.classList.toggle("no-fog", !prefs.fog);
  root.classList.toggle("reduce-motion", prefs.reduceMotion);
  root.classList.toggle("compact", prefs.compact);
  root.classList.toggle("text-large", prefs.largeText);
  if (device !== lastDevice) {
    lastDevice = device;
    subs.forEach(fn => fn(prefs));
  }
}

export function initPrefs() {
  load();
  apply();
  phoneQuery?.addEventListener?.("change", apply);
  colorSchemeQuery?.addEventListener?.("change", apply);
  window.addEventListener("resize", apply, { passive: true });
  window.addEventListener("orientationchange", apply);
}
