# EMARNI v10 — Messaging, Social Network & Master Admin Dashboard

Developer: **Raflido Studios** · Live: https://aminurrahmankhan94-cell.github.io/Emarni/
Stack: vanilla HTML/CSS/ES-modules, **Firebase Authentication + Firebase Realtime Database only**, WebRTC peer-to-peer calls. No build step; GitHub Pages compatible.

## What this upgrade does

- Preserves the existing app: authentication, private/group messaging, feed posts and likes/comments, friends, pet adoption, advertisements, WebRTC calls, whiteboard, weather atmosphere and notifications.
- Replaces Firebase Cloud Storage with **Realtime Database media records** (`mediaLibrary/<uid>/<key>`): images are client-compressed; voice notes are capped; videos and binary files are rejected with clear messages. Legacy hosted media URLs remain readable and are never deleted silently.
- Delivers a new **Master Admin Dashboard** at `admin.html` with 19 sections, real Firebase data, server-enforced rules, audit logging, four switchable themes, moderation, finance review, analytics exports and guarded database maintenance.
- Removes the obsolete hardcoded admin email (`abid@gmail.com`) from security rules. The sole privileged account is `infochat@emarni.com`, provisioned through the database allowlist or a custom claim.

## Admin dashboard sections

Dashboard Overview · Users · Messages (read-only, audit-logged) · Groups · Posts & Content · Media · Reports & Moderation · Advertisements · Pet Adoption · Calls · Notifications · Analytics & Exports · System Monitoring · Database Management · Audit Logs · Theme Management · General Settings · Security · About.

Every statistic and table reads live Realtime Database data. Destructive actions ask for confirmation and write an audit record. Payments are never auto-marked verified. Calls have no recording; only signalling metadata and history timestamps are stored.

## Files

| File | Purpose |
|---|---|
| `index.html`, `app.js` | User shell, navigation, auth boot, presence heartbeat |
| `chat.js`, `feed.js`, `postbox.js`, `call.js`, `board.js` | Messaging, feed, composer, WebRTC calls and whiteboard |
| `people.js`, `profile.js`, `settings.js`, `prefs.js` | Directory, profile, settings and four-theme preferences |
| `market.js` | Pet adoption (free-only) and advertisement requests |
| `notify.js`, `environment.js`, `icons.js`, `ui.js`, `media.js` | Notifications, weather atmosphere, icons, shared helpers, media rules |
| `firebase.js` | Auth + RTDB services: presence, media records, admin actions, audit, moderation, calls metadata, notifications, settings |
| `admin.html`, `admin.css`, `admin/main.js` | Admin gate, shell, router and theme persistence |
| `admin/ui.js`, `admin/data.js`, `admin/charts.js` | Shared admin helpers, watchers/aggregations, dependency-free SVG charts |
| `admin/sections/*.js` | Lazy-loaded dashboard modules (one file per section) |
| `database.rules.json` | Server-enforced security rules (publish after setup) |

## Documentation index

- `docs/ADMIN_SETUP.md` — create and provision the authorized admin account
- `docs/SECURITY.md` — authorization model, rules layout and test checklist
- `docs/MEDIA_MIGRATION.md` — RTDB-only media limits, compression and legacy records
- `docs/MIGRATION.md` — backward-compatible data migration notes
- `docs/THEMES.md` — the four themes and persistence
- `docs/DEPLOYMENT.md` — GitHub Pages deployment and rollback
- `docs/TESTING_REPORT.md` — static verification performed and live checks still required

## Quick setup (production order)

1. Publish `database.rules.json` in the Firebase Console (Realtime Database → Rules → Publish).
2. Disable or leave empty the Cloud Storage bucket; the app no longer imports the Storage SDK.
3. Create the authorized account `infochat@emarni.com` in Authentication and set `admins/<uid> = true` (see `docs/ADMIN_SETUP.md`).
4. Replace the deployed files with this folder; hard-refresh the browser; open `admin.html`.

See `docs/DEPLOYMENT.md` for exact steps and `docs/TESTING_REPORT.md` for what was verified offline versus what must be checked against the live Firebase project.

## Deploying on GitHub Pages (v11 fix)

- Put every file in this folder at the **repository root** (keep `admin/` as shipped;
  all imports are relative and resolve from the root).
- Settings → Pages → deploy from the main branch root. `.nojekyll` prevents Jekyll from
  ignoring the JavaScript folders.
- Visit `https://<user>.github.io/<repo>/` (main app) and `/admin.html` (dashboard).
- Do not open `index.html` directly with `file://` — ES modules are blocked there; use
  the HTTP/HTTPS URL.
- See `FIXES.md` for the full list of repaired bugs and new features.
