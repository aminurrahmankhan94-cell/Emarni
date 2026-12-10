# EMARNI v11 — Bug Fixes & Improvements

## What was broken and what was fixed

### 1. The web app / admin panel would not load
- **Root cause:** every file under `admin/sections/` imported the database module as
  `../firebase.js`, which resolves to a non-existent `admin/firebase.js`. The browser
  blocked the whole admin module graph, so the dashboard stayed black.
- **Fix:** corrected the import to `../../firebase.js` in all 19 admin sections
  (`overview, users, posts, ads, adoption, calls, analytics, audit, database, groups,
  media, messages, monitoring, notifications, reports, security, settings, themes, about`).
- **Fix:** `admin/main.js` never unhid the login gate when no session existed; it now
  reveals the sign-in card immediately, with a 1.2 s fallback so the page can never
  stay black even if Firebase is slow/blocked.
- All local module paths and element bindings were cross-checked; zero missing imports
  and zero missing referenced files remain.

### 2. Notification bar with categories (Chat / Calls / Pets / Ads / System)
- Bell button with unread badge in the chat side panel, next to Settings.
- Notification Center slide-over panel with filter chips:
  **All · Chat · Calls · Pets · Ads · System**.
- Automatic sources:
  - **Chat** — new direct/group messages.
  - **Calls** — incoming and missed audio/video calls.
  - **Pets** — new adoption requests on your listings.
  - **Ads** — “your ad is live” and “ad rejected” status changes.
  - **System** — admin announcements/broadcasts.
- Notifications persist locally per account, support Mark all read, unread dots,
  relative timestamps, and click-through to the relevant screen.
- The old floating quick-toast cards are kept for immediate feedback.

### 3. Chat messages were showing as large, bulky boxes
- Compact bubble geometry: tighter padding/radius, 14 px text, tighter time row.
- The Reply / Report / Delete row stays hidden until a bubble is tapped or hovered
  (previously forced visible on every phone screen, which made every message tall).
- Reaction chips and file cards are smaller; photos/audio/media are width-capped so a
  tall image can no longer stretch the bubble.

### 4. Long feed posts now collapse with “Read more / Show less”
- Posts longer than 220 characters collapse to five lines with a **Read more** button;
  tapping expands and changes to **Show less**. Applied everywhere `PostList` renders
  (Feed, profile, people).

### 5. Fast loading (0.5–1.0 s target) and a reworked loading screen
- Removed the hard ~1.9 second forced splash delay; the loader leaves as soon as the app
  is ready (typically under ~1 s), with a 1.6 s safety cap.
- **Reload no longer replays the loading screen:** after the first visit in a tab,
  `sessionStorage` marks the splash as shown and subsequent refreshes render directly.
- New branded splash: gradient badge behind the kite mark, rotating dashed rings,
  wordmark **EMARNI**, tagline *“Connecting People · Better Digital Future”*, compact meter.

### 6. Admin settings section repaired
- The Settings section failed only because of the broken import path; with the fix it
  loads, reads `adminSettings`, and saves each section with audit logging.

## Deployment for GitHub Pages
1. Push **all files from this folder to the repository root** (keep the `admin/` folder as
   shipped; every path is relative and works from the root).
2. Enable **Settings → Pages → deploy from branch /root** (or use Actions).
3. `.nojekyll` is included so GitHub does not run Jekyll on the JS folders.
4. Open `https://<user>.github.io/<repo>/` — do **not** double-click `index.html` as a
   `file://` link; ES modules are blocked on `file://` and that looks like “not running”.
5. Admin: `https://<user>.github.io/<repo>/admin.html`.

## Notes
- Firebase configuration and security rules are unchanged; write access still depends on
  the project rules and the authorized admin email.
- Existing content, features, themes, and data shapes were preserved; only the defects
  above were changed.
